// Zip de livraison avec permissions Unix (le lanceur Mac doit rester exécutable après décompression).
// Usage : node scripts/zipper.mjs <dossier-source> <nom-racine-dans-le-zip> <fichier.zip>
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const [source, racine, sortie] = process.argv.slice(2);
if (!source || !racine || !sortie) { console.error('usage : node scripts/zipper.mjs <source> <racine> <sortie.zip>'); process.exit(1); }
const EXECUTABLES = /\.(command|pl|sh)$/i;

const TABLE = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = zlib.crc32 || ((buf) => { let c = 0xffffffff; for (const b of buf) c = TABLE[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; });

function dateDos(d) {
  return { heure: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), jour: ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate() };
}

const entrees = [];
(function parcourir(abs, rel) {
  const st = fs.statSync(abs);
  if (st.isDirectory()) {
    entrees.push({ nom: rel + '/', dossier: true, mtime: st.mtime });
    for (const n of fs.readdirSync(abs).sort()) parcourir(path.join(abs, n), rel + '/' + n);
  } else entrees.push({ nom: rel, abs, mtime: st.mtime });
})(path.resolve(source), racine);

const fd = fs.openSync(sortie, 'w');
let pos = 0;
const ecrire = (b) => { fs.writeSync(fd, b); pos += b.length; };
const centrale = [];
for (const e of entrees) {
  const nom = Buffer.from(e.nom, 'utf8');
  const donnees = e.dossier ? Buffer.alloc(0) : fs.readFileSync(e.abs);
  const crc = e.dossier ? 0 : crc32(donnees);
  let methode = 0, comp = donnees;
  if (!e.dossier && donnees.length > 64) { const d = zlib.deflateRawSync(donnees, { level: 9 }); if (d.length < donnees.length) { methode = 8; comp = d; } }
  const { heure, jour } = dateDos(e.mtime);
  const mode = e.dossier ? 0o40755 : EXECUTABLES.test(e.nom) ? 0o100755 : 0o100644;
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6); local.writeUInt16LE(methode, 8);
  local.writeUInt16LE(heure, 10); local.writeUInt16LE(jour, 12); local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(comp.length, 18); local.writeUInt32LE(donnees.length, 22); local.writeUInt16LE(nom.length, 26); local.writeUInt16LE(0, 28);
  const decalage = pos;
  ecrire(local); ecrire(nom); ecrire(comp);
  const c = Buffer.alloc(46);
  c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE((3 << 8) | 20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(methode, 10);
  c.writeUInt16LE(heure, 12); c.writeUInt16LE(jour, 14); c.writeUInt32LE(crc, 16); c.writeUInt32LE(comp.length, 20); c.writeUInt32LE(donnees.length, 24);
  c.writeUInt16LE(nom.length, 28); c.writeUInt16LE(0, 30); c.writeUInt16LE(0, 32); c.writeUInt16LE(0, 34); c.writeUInt16LE(0, 36);
  c.writeUInt32LE(((mode << 16) | (e.dossier ? 0x10 : 0)) >>> 0, 38); c.writeUInt32LE(decalage, 42);
  centrale.push(Buffer.concat([c, nom]));
}
const debut = pos;
for (const c of centrale) ecrire(c);
const fin = Buffer.alloc(22);
fin.writeUInt32LE(0x06054b50, 0); fin.writeUInt16LE(centrale.length, 8); fin.writeUInt16LE(centrale.length, 10);
fin.writeUInt32LE(pos - debut, 12); fin.writeUInt32LE(debut, 16);
ecrire(fin);
fs.closeSync(fd);
console.log(`${sortie} : ${entrees.length} entrées, ${(pos / 1048576).toFixed(1)} Mo`);
