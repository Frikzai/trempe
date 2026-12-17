// Optimise les GLB Blender avec glTF-Transform : déduplication, réordonnancement et compression meshopt.
// Les originaux restent dans public/assets/models/ ; les versions compressées vont dans public/assets/models/opt/.
import fs from 'node:fs';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression } from '@gltf-transform/extensions';
import { dedup, prune, reorder } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';

const dossier = path.resolve(import.meta.dirname, '..', 'public/assets/models');
const sortie = path.join(dossier, 'opt');
fs.mkdirSync(sortie, { recursive: true });
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions([EXTMeshoptCompression]).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
for (const f of fs.readdirSync(dossier).filter((x) => x.endsWith('.glb'))) {
  const doc = await io.read(path.join(dossier, f));
  await doc.transform(dedup(), prune(), reorder({ encoder: MeshoptEncoder }));
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
  await io.write(path.join(sortie, f), doc);
  const a = fs.statSync(path.join(dossier, f)).size, b = fs.statSync(path.join(sortie, f)).size;
  console.log(`${f}: ${(a / 1e6).toFixed(2)} Mo → ${(b / 1e6).toFixed(2)} Mo`);
}
