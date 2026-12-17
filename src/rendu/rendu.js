// Chaîne de rendu WebGPU + TSL :
// passe scène en MRT (couleur, normales, métal/rugosité) → réflexions en espace écran (sol mouillé),
// occlusion ambiante GTAO, rayons de lune volumétriques (godrays), bloom HDR, tonemapping ACES,
// puis passe finale maison en espace d'affichage : distorsion (chaleur, ondes), aberration chromatique,
// flou radial, frames d'impact, désaturation du contre-coup, vignette de blessure, grain.
import * as THREE from 'three/webgpu';
import {
  pass, mrt, output, normalView, packNormalToRGB, unpackRGBToNormal, sample, metalness, roughness, vec2, vec3, vec4, float, uniform,
  Fn, mix, smoothstep, clamp, length, max, renderOutput, convertToTexture, screenUV, luminance, rand, time, fract, step, select, Loop, blendColor,
} from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { ssr } from 'three/addons/tsl/display/SSRNode.js';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { godrays } from 'three/addons/tsl/display/GodraysNode.js';
import { depthAwareBlend } from 'three/addons/tsl/display/depthAwareBlend.js';

export const COUCHE_DISTORSION = 0;   // objets de la scène de distorsion (scène séparée)
export const COUCHE_SANS_REFLET = 4;  // compat : objets toujours visibles par la caméra principale

/** MRT neutre pour les matériaux transparents (particules, traînées) : ils n'altèrent ni normales ni rugosité. */
export const MRT_NEUTRE = () => mrt({ normal: vec4(0), metalrough: vec4(0) });
/** Matériau « basique » transparent (décalques, colonnes, anneaux) qui ne touche pas aux tampons du SSR. */
export function matTransparent(opts) { const m = new THREE.MeshBasicNodeMaterial(opts); m.mrtNode = MRT_NEUTRE(); return m; }

export class Rendu {
  constructor(canvas) {
    this.canvas = canvas;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, 1, 0.08, 220);
    this.camera.layers.enable(COUCHE_SANS_REFLET);
    this.sceneDistorsion = new THREE.Scene();
    this.solY = 0;
    this.refletActif = true;
    this.qualite = 'haute';
    this.temps = 0;
    // lune : lumière directionnelle partagée par toutes les arènes (les godrays s'y accrochent)
    this.lune = new THREE.DirectionalLight(0x9fb4ff, 2);
    this.lune.castShadow = true;
    const sh = this.lune.shadow; sh.mapSize.set(2048, 2048);
    sh.camera.left = -24; sh.camera.right = 24; sh.camera.top = 24; sh.camera.bottom = -24; sh.camera.near = 1; sh.camera.far = 90;
    sh.bias = -0.0005; sh.normalBias = 0.04;
    this.scene.add(this.lune, this.lune.target);
    // autres lumières permanentes, réutilisées par chaque arène (nombre constant = pas de recompilation)
    this.hemi = new THREE.HemisphereLight(0x3a4868, 0x120e0c, 0.42);
    this.contreJour = new THREE.DirectionalLight(0x8aa4e8, 0.8);
    // lot FIXE de lumières de foyers (torches, braseros, bougies…) attribuées aux sources proches de la caméra
    this.lumieresFoyers = Array.from({ length: 6 }, () => new THREE.PointLight(0xff8a3a, 0, 9, 2));
    this.lumieresBraseros = this.lumieresFoyers; // compat
    this.scene.add(this.hemi, this.contreJour, this.contreJour.target, ...this.lumieresFoyers);
    // uniformes de la passe finale (même noms qu'avant pour le reste du jeu)
    this.u = {
      uCA: uniform(0), uRadial: uniform(0), uRadialCentre: uniform(new THREE.Vector2(0.5, 0.5)), uFlash: uniform(0), uImpact: uniform(0),
      uImpactCouleur: uniform(0), uDesat: uniform(0), uSang: uniform(0), uGrain: uniform(0.05), uVignette: uniform(0.42), uNoir: uniform(0),
      uRes: uniform(new THREE.Vector2(1, 1)), uDistForce: uniform(1), uLuneCouleur: uniform(new THREE.Color(0x9fb4ff)), uRayons: uniform(0.55),
      uBloom: uniform(0.75), uReflet: uniform(0.9),
    };
    // compat : l'ancien code écrit rendu.finale.uniforms.uNoir.value
    this.finale = { uniforms: this.u };
  }

  async init() {
    const forceWebGL = new URLSearchParams(location.search).has('webgl');
    const r = (this.renderer = new THREE.WebGPURenderer({ canvas: this.canvas, antialias: false, powerPreference: 'high-performance', forceWebGL }));
    r.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.0;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.setClearColor(0x000000, 0);
    await r.init();
    this.webgpu = !!r.backend.isWebGPUBackend;
    this.pipeline = new THREE.RenderPipeline(r);
    this.pipeline.outputColorTransform = false;
    this._construirePipeline();
    this.taille();
    addEventListener('resize', () => this.taille());
    return this;
  }

  _construirePipeline() {
    const q = this.qualite, cam = this.camera, u = this.u;
    const scenePass = pass(this.scene, cam);
    scenePass.setMRT(mrt({ output, normal: packNormalToRGB(normalView), metalrough: vec2(metalness, roughness) }));
    const col = scenePass.getTextureNode('output');
    const dep = scenePass.getTextureNode('depth');
    const norTex = scenePass.getTextureNode('normal');
    const nor = sample((uvn) => unpackRGBToNormal(norTex.sample(uvn)));
    const mr = scenePass.getTextureNode('metalrough');
    let hdr = col;
    this.passeSSR = null; this.passeAO = null; this.passeRayons = null;
    if (q !== 'basse') {
      // le canal « métal » du MRT sert de masque de réflectivité (le sol y écrit l'humidité des flaques)
      const s = (this.passeSSR = ssr(col, dep, nor, { metalnessNode: mr.r, roughnessNode: mr.g, reflectNonMetals: false, camera: cam }));
      s.maxDistance.value = 9; s.thickness.value = 0.06; s.quality.value = q === 'haute' ? 0.6 : 0.4; s.resolutionScale = q === 'haute' ? 0.6 : 0.45;
      const lisse = float(1).sub(mr.g.clamp(0, 1)); // les surfaces rugueuses gardent leur propre ombrage
      hdr = blendColor(vec4(hdr.rgb, 1), vec4(s.rgb, clamp(s.a, 0, 1).mul(mr.r.clamp(0, 1)).mul(lisse.mul(lisse)).mul(u.uReflet)));
      this._dbgSSR = hdr;
      const a = (this.passeAO = ao(dep, nor, cam));
      a.resolutionScale = 0.5; a.radius.value = 0.35; a.samples.value = q === 'haute' ? 16 : 8;
      hdr = hdr.mul(mix(float(1), a.getTextureNode().r, 0.85));
      this._dbgAO = hdr;
    }
    if (q === 'haute') {
      const g = (this.passeRayons = godrays(dep, cam, this.lune));
      g.resolutionScale = 0.5; g.density.value = 0.12; g.maxDensity.value = 0.3; g.distanceAttenuation.value = 2.2;
      hdr = depthAwareBlend(convertToTexture(hdr), g.getTextureNode(), dep, cam, { blendColor: u.uLuneCouleur, edgeRadius: 2, edgeStrength: 2 });
    }
    hdr = hdr.add(bloom(hdr, 0.75, 0.55, 0.9).mul(u.uBloom));
    const ldr = convertToTexture(renderOutput(hdr));
    // tampon de distorsion (demi-résolution)
    const pd = pass(this.sceneDistorsion, cam);
    pd.setResolutionScale(0.5);
    const dist = pd.getTextureNode('output');

    const finale = Fn(() => {
      const d = dist.sample(screenUV).xy;
      const uvD = screenUV.add(d.mul(0.045).mul(u.uDistForce)).toVar();
      const caAmt = float(0.0035).add(u.uCA.mul(0.022)).add(length(d).mul(0.08)).toVar();
      const dir = uvD.sub(u.uRadialCentre).toVar();
      const acc = vec3(0).toVar(); const w = float(0).toVar();
      Loop(10, ({ i }) => {
        const t = float(i).div(9);
        const k = float(1).sub(t.mul(u.uRadial).mul(0.16));
        const wi = float(1).sub(t.mul(0.6));
        const p = u.uRadialCentre.add(dir.mul(k));
        const o = p.sub(0.5).mul(caAmt);
        acc.addAssign(vec3(ldr.sample(p.add(o)).r, ldr.sample(p).g, ldr.sample(p.sub(o)).b).mul(wi));
        w.addAssign(wi);
      });
      const c = acc.div(w).toVar();
      const lum = luminance(c).toVar();
      // contre-coup : désaturation sauf les braises
      const chaud = smoothstep(0.06, 0.32, c.r.sub(max(c.g.mul(0.75), c.b)));
      const gris = vec3(lum).mul(vec3(0.86, 0.93, 1.08));
      c.assign(mix(c, mix(gris, c.mul(1.15), chaud), u.uDesat));
      // ombres légèrement bleutées
      c.addAssign(vec3(-0.006, 0.0, 0.014).mul(float(1).sub(smoothstep(0.0, 0.35, lum))));
      // vignette + blessure
      const q2 = screenUV.sub(0.5).mul(vec2(u.uRes.x.div(u.uRes.y), 1));
      const vig = float(1).sub(smoothstep(0.25, 0.95, length(q2).mul(u.uSang.mul(0.4).add(1)))).toVar();
      c.mulAssign(mix(float(1).sub(u.uVignette), float(1), vig));
      c.assign(mix(c, c.mul(vec3(1.4, 0.25, 0.2)).add(vec3(0.12, 0, 0)), float(1).sub(vig).mul(u.uSang)));
      // frame d'impact : noir et blanc dur, inversé
      const v = step(0.24, lum.add(rand(screenUV.mul(3)).mul(0.04)));
      const bn = select(u.uImpact.greaterThan(0.5), vec3(float(1).sub(v)), vec3(v));
      const teinte = mix(vec3(1), vec3(1.0, 0.55, 0.22), u.uImpactCouleur);
      c.assign(mix(c, bn.mul(teinte), smoothstep(0.02, 0.2, u.uImpact)));
      c.addAssign(vec3(1.0, 0.96, 0.9).mul(u.uFlash));
      // grain
      const g = rand(screenUV.mul(u.uRes).add(fract(time.mul(61.7)).mul(100))).sub(0.5);
      c.addAssign(g.mul(u.uGrain).mul(float(1.2).sub(lum)));
      c.mulAssign(float(1).sub(u.uNoir));
      return vec4(c, 1);
    });
    this.pipeline.outputNode = finale();
    // vues de diagnostic (window.__jeu.rendu.debug = 'ssr' puis regler())
    if (this.debug === 'ssr' && this.passeSSR) this.pipeline.outputNode = vec4(this.passeSSR.rgb, 1);
    if (this.debug === 'ssra' && this.passeSSR) this.pipeline.outputNode = vec4(vec3(this.passeSSR.a), 1);
    if (this.debug === 'mr') this.pipeline.outputNode = vec4(mr.rg, 0, 1);
    if (this.debug === 'nor') this.pipeline.outputNode = vec4(norTex.rgb, 1);
    if (this.debug === 'col') this.pipeline.outputNode = vec4(col.rgb, 1);
    if (this.debug === 'apresSSR') this.pipeline.outputNode = vec4(this._dbgSSR.rgb, 1);
    if (this.debug === 'apresAO') this.pipeline.outputNode = vec4(this._dbgAO.rgb, 1);
    if (this.debug === 'ao' && this.passeAO) this.pipeline.outputNode = vec4(vec3(this.passeAO.getTextureNode().r), 1);
    if (this.debug === 'gr' && this.passeRayons) this.pipeline.outputNode = vec4(this.passeRayons.getTextureNode().rgb, 1);
    this.pipeline.needsUpdate = true;
  }

  regler(qualite) {
    this.qualite = qualite;
    if (!this.renderer) return;
    const pr = qualite === 'haute' ? Math.min(devicePixelRatio, 1.5) : qualite === 'moyenne' ? 1 : 0.8;
    this.renderer.setPixelRatio(pr);
    this._construirePipeline();
    this.taille();
  }

  taille() {
    const w = innerWidth, h = innerHeight;
    if (!this.renderer) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    const pr = this.renderer.getPixelRatio();
    this.u.uRes.value.set(w * pr, h * pr);
    // au-delà du 1080p, les passes coûteuses réduisent leur résolution interne
    const f = Math.max(0.55, Math.min(1, Math.sqrt(2.1e6 / (w * h * pr * pr))));
    if (this.passeSSR) this.passeSSR.resolutionScale = (this.qualite === 'haute' ? 0.6 : 0.45) * f;
    if (this.passeAO) this.passeAO.resolutionScale = 0.5 * f;
    if (this.passeRayons) this.passeRayons.resolutionScale = 0.5 * f;
  }

  /** Environnement HDRI (réflexions des armures). WebGPU pré-filtre automatiquement. */
  environnement(texture, intensite = 0.35) {
    this.scene.environment = texture;
    this.scene.environmentIntensity = intensite;
    return texture;
  }

  rendre(dt, juice) {
    this.temps += dt;
    const u = this.u;
    if (juice) {
      u.uCA.value = juice.ca; u.uRadial.value = juice.radial; u.uRadialCentre.value.set(juice.radialCentre[0], juice.radialCentre[1]);
      u.uFlash.value = juice.flash; u.uImpact.value = juice.impact; u.uImpactCouleur.value = juice.impactCouleur;
      u.uDesat.value = juice.desat; u.uSang.value = juice.sang;
    }
    u.uLuneCouleur.value.copy(this.lune.color).multiplyScalar(Math.min(1.6, this.lune.intensity * 0.45) * u.uRayons.value);
    this.pipeline.render();
  }
}
