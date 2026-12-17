// Pluie entièrement animée sur GPU (TSL : traits étirés autour de la caméra) + gouttes au sol (éclaboussures CPU).
import * as THREE from 'three/webgpu';
import { Fn, uniform, vec2, vec3, vec4, float, mod, normalize, smoothstep, varying, positionGeometry, cameraViewMatrix, cameraProjectionMatrix, instancedBufferAttribute } from 'three/tsl';
import { COUCHE_SANS_REFLET, MRT_NEUTRE } from './rendu.js';

export class Pluie {
  constructor(scene, n = 9000) {
    const quad = new THREE.PlaneGeometry(1, 1);
    const g = new THREE.InstancedBufferGeometry();
    g.index = quad.index; g.setAttribute('position', quad.attributes.position);
    const gr = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { gr[i * 4] = Math.random() - 0.5; gr[i * 4 + 1] = Math.random(); gr[i * 4 + 2] = Math.random() - 0.5; gr[i * 4 + 3] = Math.random(); }
    const attr = new THREE.InstancedBufferAttribute(gr, 4);
    g.setAttribute('aGraine', attr);
    g.instanceCount = n;
    const u = (this.u = {
      uTemps: uniform(0), uCentre: uniform(new THREE.Vector3()), uVent: uniform(new THREE.Vector3(0.12, 0, 0.05)),
      uVitesse: uniform(14), uBoite: uniform(26), uCouleur: uniform(new THREE.Color(0.55, 0.62, 0.75)), uIntensite: uniform(0.32),
    });
    const graine = instancedBufferAttribute(attr, 'vec4');
    const B = u.uBoite;
    // position monde de la goutte (avant étirement)
    const goutte = Fn(() => {
      const chute = u.uTemps.mul(u.uVitesse).mul(graine.w.mul(0.3).add(0.85));
      const y = mod(graine.y.mul(B).sub(chute), B).sub(B.mul(0.3));
      const x0 = graine.x.mul(B).add(u.uVent.x.mul(y));
      const z0 = graine.z.mul(B).add(u.uVent.z.mul(y));
      const x = mod(x0.sub(u.uCentre.x).add(B.mul(0.5)), B).sub(B.mul(0.5)).add(u.uCentre.x);
      const z = mod(z0.sub(u.uCentre.z).add(B.mul(0.5)), B).sub(B.mul(0.5)).add(u.uCentre.z);
      return vec3(x, y, z);
    });
    const dir = normalize(vec3(u.uVent.x, -1, u.uVent.z));
    const mvPos = Fn(() => {
      const monde = goutte().add(dir.mul(positionGeometry.y.mul(0.55)));
      const mv = cameraViewMatrix.mul(vec4(monde, 1)).toVar();
      const dv = normalize(cameraViewMatrix.mul(vec4(dir, 0)).xyz);
      const perp = normalize(vec2(dv.y.negate(), dv.x));
      mv.xy.addAssign(perp.mul(positionGeometry.x.mul(0.006).mul(float(1).sub(mv.z.mul(0.02)))));
      return mv;
    });
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    m.vertexNode = cameraProjectionMatrix.mul(mvPos());
    const py = positionGeometry.y.add(0.5);
    const alpha = varying(smoothstep(0.0, 0.3, py).mul(float(1).sub(smoothstep(0.7, 1.0, py)))
      .mul(smoothstep(-0.2, 0.6, goutte().y)).mul(smoothstep(0.5, 4.0, mvPos().z.negate())));
    m.colorNode = vec4(u.uCouleur.mul(alpha).mul(u.uIntensite), 1);
    m.mrtNode = MRT_NEUTRE();
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 40; this.mesh.layers.set(COUCHE_SANS_REFLET);
    scene.add(this.mesh);
    this.cumul = 0;
    this.densite = 1;
  }
  maj(dt, centre, particules, intensiteLumiere = 1) {
    this.u.uTemps.value += dt;
    this.u.uCentre.value.copy(centre);
    this.u.uIntensite.value = 0.22 * this.densite * intensiteLumiere;
    this.mesh.visible = this.densite > 0.01;
    this.cumul += dt * 70 * this.densite;
    while (this.cumul > 1) {
      this.cumul -= 1;
      const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * 9;
      const x = centre.x + Math.cos(a) * r, z = centre.z + Math.sin(a) * r;
      particules.fum.emettre({ x, y: 0.02, z, vx: (Math.random() - 0.5) * 0.6, vy: 1.4 + Math.random(), vz: (Math.random() - 0.5) * 0.6, vie: 0.25, taille: 0.018, tailleFin: 0.005, gravite: 14, r: 0.8, g: 0.85, b: 0.9, alpha: 0.45, variante: 0.1 });
    }
  }
}
