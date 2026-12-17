// Compresse les textures JPG du manifest en KTX2 (Basis Universal) : ETC1S pour les couleurs, UASTC pour normales et ARM.
// Usage : node scripts/compresser-textures.mjs [--un]   (--un : une seule texture, pour tester)
import fs from 'node:fs';
import path from 'node:path';
import jpeg from 'jpeg-js';
import { encodeToKTX2 } from 'ktx2-encoder';

const racine = path.resolve(import.meta.dirname, '..', 'public');
const manifest = JSON.parse(fs.readFileSync(path.join(racine, 'assets/manifest.json'), 'utf8'));
const decodeur = async (buf) => { const img = jpeg.decode(buf, { useTArray: true, formatAsRGBA: true, maxMemoryUsageInMB: 2048 }); return { data: new Uint8Array(img.data), width: img.width, height: img.height }; };
const un = process.argv.includes('--un');
let avant = 0, apres = 0, n = 0;
for (const [cle, t] of Object.entries(manifest.textures)) {
  for (const [carte, rel] of Object.entries(t)) {
    if (typeof rel !== 'string' || !rel.endsWith('.jpg')) continue;
    const src = path.join(racine, rel), dst = src.replace(/\.jpg$/, '.ktx2');
    const couleur = carte === 'diff';
    const t0 = Date.now();
    const donnees = await encodeToKTX2(new Uint8Array(fs.readFileSync(src)), {
      isUASTC: !couleur, qualityLevel: couleur ? 200 : undefined, compressionLevel: 2, generateMipmap: true,
      isSetKTX2SRGBTransferFunc: couleur, isNormalMap: carte === 'nor', isKTX2File: true, isYFlip: true, enableRDO: !couleur, rdoQualityLevel: 1.5, imageDecoder: decodeur,
    });
    fs.writeFileSync(dst, donnees);
    const a = fs.statSync(src).size, b = donnees.length; avant += a; apres += b; n++;
    console.log(`${cle}.${carte}: ${(a / 1e6).toFixed(2)} Mo jpg → ${(b / 1e6).toFixed(2)} Mo ktx2 (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
    t[carte + 'Ktx2'] = rel.replace(/\.jpg$/, '.ktx2');
    if (un) break;
  }
  if (un) break;
}
if (!un) fs.writeFileSync(path.join(racine, 'assets/manifest.json'), JSON.stringify(manifest, null, 2));
console.log(`${n} textures : ${(avant / 1e6).toFixed(1)} Mo → ${(apres / 1e6).toFixed(1)} Mo (en mémoire GPU : compressées, ~4 à 8× moins que le JPG décodé)`);
