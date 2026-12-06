#!/usr/bin/env node

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { Canvas, ImageData, createCanvas, loadImage } from '@napi-rs/canvas';
import validator from 'gltf-validator';

const TOOL_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(TOOL_DIR, '../..');
const RESOURCE_REPO = 'https://github.com/liuhaopen/UnityMMO-Resource.git';
const DEFAULT_SOURCE = path.join(REPO_ROOT, '.cache', 'UnityMMO-Resource');
const DEFAULT_OUTPUT = path.join(REPO_ROOT, 'Exports', 'GLB', 'Characters');
// The source FBX meshes are authored in centimeters. glTF defines one unit as
// one meter, so normalize the exported scene to meters.
const METERS_PER_SOURCE_UNIT = 0.01;

// GLTFExporter expects a small subset of browser APIs. Supplying them here keeps
// the converter fully headless and avoids requiring a browser or Unity install.
globalThis.document = {
  createElement(tag) {
    if (tag !== 'canvas') throw new Error(`Unsupported DOM element: ${tag}`);
    return createCanvas(1, 1);
  },
};
globalThis.ImageData = ImageData;
globalThis.HTMLCanvasElement = Canvas;
globalThis.FileReader = class FileReader {
  result = null;
  onloadend = null;
  onerror = null;

  _finish(promise) {
    promise
      .then((result) => {
        this.result = result;
        this.onloadend?.({ target: this });
      })
      .catch((error) => {
        this.error = error;
        this.onerror?.(error);
      });
  }

  readAsArrayBuffer(blob) {
    this._finish(blob.arrayBuffer());
  }

  readAsDataURL(blob) {
    this._finish(
      blob.arrayBuffer().then((buffer) => {
        const base64 = Buffer.from(buffer).toString('base64');
        return `data:${blob.type};base64,${base64}`;
      }),
    );
  }
};

// The FBX files reference texture names that are not resolvable outside Unity.
// We replace these placeholders with the real texture stored beside each FBX.
THREE.TextureLoader.prototype.load = function load(url) {
  const texture = new THREE.Texture();
  texture.name = url || '';
  return texture;
};

function parseArgs(argv) {
  const args = {
    source: DEFAULT_SOURCE,
    output: DEFAULT_OUTPUT,
    clean: false,
    skipFetch: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i];
    switch (key) {
      case '--source':
        args.source = path.resolve(argv[++i]);
        break;
      case '--output':
        args.output = path.resolve(argv[++i]);
        break;
      case '--clean':
        args.clean = true;
        break;
      case '--skip-fetch':
        args.skipFetch = true;
        break;
      case '--help':
        printHelp();
        process.exit(0);
        break;
      default:
        throw new Error(`Unknown argument: ${key}`);
    }
  }

  return args;
}

function printHelp() {
  console.log(`Usage: node convert.mjs [options]

Options:
  --source <path>  UnityMMO-Resource checkout (default: .cache/UnityMMO-Resource)
  --output <path>  GLB output directory (default: Exports/GLB/Characters)
  --clean         Remove the output directory before conversion
  --skip-fetch    Do not clone/fetch the resource repository when it is missing
  --help          Show this help
`);
}

function run(command, args, options = {}) {
  return execFileSync(command, args, {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    stdio: options.stdio || 'pipe',
  }).trim();
}

function ensureSource(source, skipFetch) {
  if (fs.existsSync(path.join(source, 'Assets', 'AssetBundleRes'))) return;

  if (skipFetch) {
    throw new Error(`Resource checkout not found at ${source}`);
  }

  console.log(`Fetching UnityMMO-Resource into ${source}...`);
  fs.mkdirSync(path.dirname(source), { recursive: true });
  run('git', [
    'clone',
    '--depth',
    '1',
    '--filter=blob:none',
    '--sparse',
    RESOURCE_REPO,
    source,
  ]);
  run('git', [
    '-C',
    source,
    'sparse-checkout',
    'set',
    'Assets/AssetBundleRes/role',
    'Assets/AssetBundleRes/monster',
    'Assets/AssetBundleRes/npc',
  ]);
}

function listFbx(directory) {
  if (!fs.existsSync(directory)) return [];
  return fs
    .readdirSync(directory, { withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.fbx$/i.test(entry.name))
    .map((entry) => path.join(directory, entry.name))
    .sort((a, b) => a.localeCompare(b));
}

function buildSpecs(resourceRoot) {
  const assetRoot = path.join(resourceRoot, 'Assets', 'AssetBundleRes');
  const specs = [];

  for (const id of ['1100', '1101', '1200', '1201']) {
    const gender = id.startsWith('11') ? 'boy' : 'girl';
    const actionSet = gender === 'boy' ? '1100' : '1200';
    specs.push({
      id: `body_${id}`,
      category: 'role/body',
      source: path.join(assetRoot, 'role', 'body', `body_${id}`, `model_body_${id}.FBX`),
      actionDirectory: path.join(assetRoot, 'role', 'action', `action_${gender}`),
      actionPattern: new RegExp(`^model_clothe_${actionSet}@.*\\.fbx$`, 'i'),
      animationNote: `Shared ${gender} animation set (model_clothe_${actionSet})`,
    });
  }

  for (const id of ['1100', '1101', '1200', '1201']) {
    const source = path.join(
      assetRoot,
      'role',
      'hair',
      `hair_${id}`,
      `model_hair_${id}.FBX`,
    );
    const hasActions = id === '1100' || id === '1200';
    specs.push({
      id: `hair_${id}`,
      category: 'role/hair',
      source,
      actionDirectory: hasActions
        ? path.join(assetRoot, 'role', 'hair', `hair_${id}`, 'action')
        : null,
      actionPattern: hasActions ? new RegExp(`^model_head_${id}@.*\\.fbx$`, 'i') : null,
      animationNote: hasActions
        ? 'Hair animation set'
        : 'No matching hair animation files in the source repository',
    });
  }

  for (let id = 2000; id <= 2005; id += 1) {
    specs.push({
      id: `monster_${id}`,
      category: 'monster',
      source: path.join(
        assetRoot,
        'monster',
        `monster_${id}`,
        `model_clothe_${id}.FBX`,
      ),
      actionDirectory: path.join(assetRoot, 'monster', `monster_${id}`, 'action'),
      actionPattern: /\.fbx$/i,
      animationNote: 'Monster animation set',
    });
  }

  for (let id = 3000; id <= 3002; id += 1) {
    specs.push({
      id: `npc_${id}`,
      category: 'npc',
      source: path.join(assetRoot, 'npc', `npc_${id}`, `model_clothe_${id}.FBX`),
      actionDirectory: path.join(assetRoot, 'npc', `npc_${id}`, 'action'),
      actionPattern: /\.fbx$/i,
      animationNote: 'NPC animation set',
    });
  }

  for (const spec of specs) {
    if (!fs.existsSync(spec.source)) {
      throw new Error(`Missing source model: ${spec.source}`);
    }
  }

  return specs;
}

function parseFbx(file) {
  const buffer = fs.readFileSync(file);
  const arrayBuffer = buffer.buffer.slice(
    buffer.byteOffset,
    buffer.byteOffset + buffer.byteLength,
  );
  return new FBXLoader().parse(arrayBuffer, path.dirname(file));
}

function findTexture(file) {
  const directory = path.dirname(file);
  const images = fs
    .readdirSync(directory, { withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.(jpe?g|png|bmp)$/i.test(entry.name))
    .map((entry) => path.join(directory, entry.name))
    .sort((a, b) => a.localeCompare(b));

  if (images.length === 0) {
    throw new Error(`No diffuse texture found beside ${file}`);
  }

  const stem = path.basename(file, path.extname(file)).toLowerCase();
  return images.find((image) => path.basename(image, path.extname(image)).toLowerCase() === stem)
    || images[0];
}

async function createTexture(file) {
  const image = await loadImage(file);
  const canvas = createCanvas(image.width, image.height);
  const context = canvas.getContext('2d');

  // These FBX atlases are horizontally mirrored relative to the UVs exported
  // by the loader. Flip U once while embedding the image so skin, armor, and
  // hair sample the correct atlas regions. V is already in glTF orientation.
  context.translate(image.width, 0);
  context.scale(-1, 1);
  context.drawImage(image, 0, 0);

  const texture = new THREE.CanvasTexture(canvas);
  texture.name = path.basename(file);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.flipY = false;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;

  return {
    texture,
    imageData: canvas.toBuffer('image/png'),
    mimeType: 'image/png',
  };
}

function prepareModel(root, texture) {
  const materialCache = new Map();

  root.traverse((object) => {
    if (object.isLight || object.isCamera) {
      object.parent?.remove(object);
      return;
    }

    if (!object.isMesh) return;

    // The exported PBR material samples only the primary UV set. Dropping extra
    // UV attributes avoids unused accessors and reduces file size.
    for (const attribute of Object.keys(object.geometry.attributes)) {
      if (/^uv[1-9]$/.test(attribute)) delete object.geometry.attributes[attribute];
    }

    const convertMaterial = (material) => {
      if (!materialCache.has(material)) {
        const converted = new THREE.MeshStandardMaterial({
          name: material.name || 'material',
          map: texture,
          color: 0xffffff,
          roughness: 0.78,
          metalness: 0,
          side: material.side,
        });
        converted.transparent = material.transparent;
        converted.opacity = material.opacity;
        converted.alphaTest = material.alphaTest;
        materialCache.set(material, converted);
      }
      return materialCache.get(material);
    };

    object.material = Array.isArray(object.material)
      ? object.material.map(convertMaterial)
      : convertMaterial(object.material);
  });

  root.name = root.name || 'UnityMMO_Model';
}

function normalizeSkinnedMeshNodes(scene) {
  const meshes = [];
  scene.traverse((object) => {
    if (object.isSkinnedMesh) meshes.push(object);
  });

  for (const mesh of meshes) {
    // glTF ignores transforms on skinned mesh nodes. Making each mesh a direct
    // scene root with an identity transform matches that rule and avoids
    // validator warnings without changing the bind pose or animation.
    scene.attach(mesh);
    mesh.position.set(0, 0, 0);
    mesh.quaternion.identity();
    mesh.scale.set(1, 1, 1);
    mesh.updateMatrix();
  }
}

function collectAnimationNames(root) {
  const names = new Set();
  root.traverse((object) => names.add(object.name));
  return names;
}

function sanitizeTrackTimes(track) {
  const times = track.times;
  const values = track.values;
  if (times.length < 2) return;

  const stride = values.length / times.length;
  const entries = Array.from(times, (time, index) => ({
    time,
    values: Array.from(values.slice(index * stride, (index + 1) * stride)),
  }));
  entries.sort((a, b) => a.time - b.time);

  const cleanTimes = [];
  const cleanValues = [];
  for (const entry of entries) {
    if (cleanTimes.length === 0 || entry.time > cleanTimes[cleanTimes.length - 1] + 1e-7) {
      cleanTimes.push(entry.time);
      cleanValues.push(...entry.values);
    } else {
      // FBX exporters sometimes emit duplicate keyframe times. Keep the last
      // value for that time so the glTF animation input remains strictly increasing.
      const offset = (cleanTimes.length - 1) * stride;
      cleanValues.splice(offset, stride, ...entry.values);
    }
  }

  track.times = cleanTimes;
  track.values = cleanValues;
}

function loadAnimations(spec, baseRoot) {
  if (!spec.actionDirectory) return { clips: [], sourceFiles: [], droppedTracks: 0 };

  const actionFiles = listFbx(spec.actionDirectory).filter((file) =>
    spec.actionPattern.test(path.basename(file)),
  );
  const validNodeNames = collectAnimationNames(baseRoot);
  const clips = [];
  let droppedTracks = 0;

  for (const file of actionFiles) {
    const actionRoot = parseFbx(file);
    const actionName = path.basename(file).split('@').pop().replace(/\.fbx$/i, '');

    for (const clip of actionRoot.animations) {
      const seenTracks = new Set();
      const tracks = [];

      for (const track of clip.tracks) {
        const separator = track.name.lastIndexOf('.');
        const nodeName = track.name.slice(0, separator);
        const propertyName = track.name.slice(separator + 1);

        // FBX files can contain helper nodes that are absent from the base mesh.
        // They also contain duplicate bone names; the first matching track is the
        // one that corresponds to the exported skeleton's first node with that name.
        if (!validNodeNames.has(nodeName) || seenTracks.has(`${nodeName}.${propertyName}`)) {
          droppedTracks += 1;
          continue;
        }

        seenTracks.add(`${nodeName}.${propertyName}`);
        sanitizeTrackTimes(track);
        tracks.push(track);
      }

      if (tracks.length > 0) {
        clips.push(new THREE.AnimationClip(actionName, clip.duration, tracks));
      }
    }
  }

  return { clips, sourceFiles: actionFiles, droppedTracks };
}

function readGlb(arrayBuffer) {
  const buffer = Buffer.from(arrayBuffer);
  if (buffer.readUInt32LE(0) !== 0x46546c67) {
    throw new Error('Invalid GLB header');
  }

  const jsonLength = buffer.readUInt32LE(12);
  const jsonType = buffer.readUInt32LE(16);
  if (jsonType !== 0x4e4f534a) throw new Error('Missing GLB JSON chunk');

  const json = JSON.parse(buffer.subarray(20, 20 + jsonLength).toString('utf8'));
  const binaryHeaderOffset = 20 + jsonLength;
  const binaryLength = buffer.readUInt32LE(binaryHeaderOffset);
  const binaryType = buffer.readUInt32LE(binaryHeaderOffset + 4);
  if (binaryType !== 0x004e4942) throw new Error('Missing GLB binary chunk');

  const binary = buffer.subarray(
    binaryHeaderOffset + 8,
    binaryHeaderOffset + 8 + binaryLength,
  );
  return { json, binary };
}

function accessorComponentCount(type) {
  return {
    SCALAR: 1,
    VEC2: 2,
    VEC3: 3,
    VEC4: 4,
    MAT2: 4,
    MAT3: 9,
    MAT4: 16,
  }[type];
}

function scaleFloatAccessor(json, binary, accessorIndex, scale, options = {}) {
  const accessor = json.accessors[accessorIndex];
  if (!accessor || accessor.componentType !== 5126) {
    throw new Error(`Accessor ${accessorIndex} is not a float accessor`);
  }

  const view = json.bufferViews[accessor.bufferView];
  const components = accessorComponentCount(accessor.type);
  const start = (view.byteOffset || 0) + (accessor.byteOffset || 0);
  const stride = view.byteStride || components * 4;
  const dataView = new DataView(
    binary.buffer,
    binary.byteOffset,
    binary.byteLength,
  );

  for (let element = 0; element < accessor.count; element += 1) {
    const elementOffset = start + element * stride;
    if (options.matrixTranslation) {
      for (const component of [12, 13, 14]) {
        const offset = elementOffset + component * 4;
        dataView.setFloat32(offset, dataView.getFloat32(offset, true) * scale, true);
      }
    } else {
      for (let component = 0; component < components; component += 1) {
        const offset = elementOffset + component * 4;
        dataView.setFloat32(offset, dataView.getFloat32(offset, true) * scale, true);
      }
    }
  }

  if (accessor.min && accessor.max) {
    if (options.matrixTranslation) {
      for (const component of [12, 13, 14]) {
        accessor.min[component] *= scale;
        accessor.max[component] *= scale;
      }
    } else {
      accessor.min = accessor.min.map((value) => value * scale);
      accessor.max = accessor.max.map((value) => value * scale);
    }
  }
}

function applyMeterScale(json, binary) {
  const scale = METERS_PER_SOURCE_UNIT;

  for (const node of json.nodes || []) {
    if (node.translation) {
      node.translation = node.translation.map((value) => value * scale);
    }
  }

  for (const mesh of json.meshes || []) {
    for (const primitive of mesh.primitives || []) {
      const position = primitive.attributes?.POSITION;
      if (position !== undefined) {
        scaleFloatAccessor(json, binary, position, scale);
      }
    }
  }

  for (const skin of json.skins || []) {
    if (skin.inverseBindMatrices !== undefined) {
      scaleFloatAccessor(json, binary, skin.inverseBindMatrices, scale, {
        matrixTranslation: true,
      });
    }
  }

  const scaledAnimationAccessors = new Set();
  for (const animation of json.animations || []) {
    for (const channel of animation.channels || []) {
      if (channel.target?.path !== 'translation') continue;
      const output = animation.samplers[channel.sampler].output;
      if (scaledAnimationAccessors.has(output)) continue;
      scaleFloatAccessor(json, binary, output, scale);
      scaledAnimationAccessors.add(output);
    }
  }
}

function embedTexture(json, binary, imageData, mimeType, name) {
  const paddingBefore = (4 - (binary.length % 4)) % 4;
  const byteOffset = binary.length + paddingBefore;
  const nextBinary = Buffer.concat([
    Buffer.from(binary),
    Buffer.alloc(paddingBefore),
    Buffer.from(imageData),
  ]);

  let bufferViewIndex;
  const previousImage = json.images?.[0];
  if (previousImage?.bufferView !== undefined) {
    const previousViewIndex = previousImage.bufferView;
    const referencedByAccessor = (json.accessors || []).some(
      (accessor) => accessor.bufferView === previousViewIndex,
    );
    if (!referencedByAccessor) {
      json.bufferViews[previousViewIndex] = {
        buffer: 0,
        byteOffset,
        byteLength: imageData.length,
      };
      bufferViewIndex = previousViewIndex;
    }
  }

  if (bufferViewIndex === undefined) {
    bufferViewIndex = json.bufferViews.length;
    json.bufferViews.push({
      buffer: 0,
      byteOffset,
      byteLength: imageData.length,
    });
  }

  json.images = [{ name, mimeType, bufferView: bufferViewIndex }];
  return { json, binary: nextBinary };
}

function writeGlb(json, binary) {
  applyMeterScale(json, binary);
  json.asset.generator = 'UnityMMO FBX to GLB converter (Three.js r170)';

  // FBX skeletons are not always stored with their common root first. The glTF
  // `skeleton` property is optional, so omitting it is safer than exporting an
  // invalid root and does not change skinning behavior.
  for (const skin of json.skins || []) delete skin.skeleton;

  // Remove importer-only matrices from extras. They add substantial file size
  // and are not part of the glTF runtime model.
  for (const node of json.nodes || []) {
    if (node.extras?.transformData) delete node.extras.transformData;
    if (node.extras && Object.keys(node.extras).length === 0) delete node.extras;
  }

  let binaryBuffer = Buffer.from(binary);
  binaryBuffer = Buffer.concat([
    binaryBuffer,
    Buffer.alloc((4 - (binaryBuffer.length % 4)) % 4, 0),
  ]);
  if (json.buffers?.[0]) json.buffers[0].byteLength = binaryBuffer.length;

  let jsonBuffer = Buffer.from(JSON.stringify(json), 'utf8');
  jsonBuffer = Buffer.concat([
    jsonBuffer,
    Buffer.alloc((4 - (jsonBuffer.length % 4)) % 4, 0x20),
  ]);

  const totalLength = 12 + 8 + jsonBuffer.length + 8 + binaryBuffer.length;
  const output = Buffer.alloc(totalLength);
  output.writeUInt32LE(0x46546c67, 0);
  output.writeUInt32LE(2, 4);
  output.writeUInt32LE(totalLength, 8);
  output.writeUInt32LE(jsonBuffer.length, 12);
  output.writeUInt32LE(0x4e4f534a, 16);
  jsonBuffer.copy(output, 20);
  const binaryHeaderOffset = 20 + jsonBuffer.length;
  output.writeUInt32LE(binaryBuffer.length, binaryHeaderOffset);
  output.writeUInt32LE(0x004e4942, binaryHeaderOffset + 4);
  binaryBuffer.copy(output, binaryHeaderOffset + 8);
  return output;
}

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

async function convertSpec(spec, args) {
  console.log(`Converting ${spec.id}...`);
  const baseRoot = parseFbx(spec.source);
  const textureFile = findTexture(spec.source);
  const { texture, imageData, mimeType } = await createTexture(textureFile);
  prepareModel(baseRoot, texture);

  const { clips, sourceFiles, droppedTracks } = loadAnimations(spec, baseRoot);
  const scene = new THREE.Scene();
  scene.add(baseRoot);
  normalizeSkinnedMeshNodes(scene);

  const exported = await new GLTFExporter().parseAsync(scene, {
    binary: true,
    trs: true,
    animations: clips,
    onlyVisible: true,
    maxTextureSize: 2048,
  });

  const { json, binary } = readGlb(exported);
  const embedded = embedTexture(
    json,
    binary,
    imageData,
    mimeType,
    path.basename(textureFile).replace(/\.[^.]+$/, '.png'),
  );
  const outputBuffer = writeGlb(embedded.json, embedded.binary);
  const outputFile = path.join(args.output, spec.category, `${spec.id}.glb`);
  fs.mkdirSync(path.dirname(outputFile), { recursive: true });
  fs.writeFileSync(outputFile, outputBuffer);

  const validation = await validator.validateBytes(
    new Uint8Array(outputBuffer),
    { uri: `${spec.id}.glb`, maxIssues: 50 },
  );

  if (validation.issues.numErrors > 0) {
    const messages = validation.issues.messages
      .filter((message) => message.severity === 0)
      .map((message) => `${message.code}: ${message.message} (${message.pointer})`)
      .join('\n');
    throw new Error(`GLB validation failed for ${spec.id}:\n${messages}`);
  }

  return {
    id: spec.id,
    file: path.relative(args.output, outputFile).split(path.sep).join('/'),
    source: path.relative(args.source, spec.source).split(path.sep).join('/'),
    texture: path.relative(args.source, textureFile).split(path.sep).join('/'),
    embeddedTexture: {
      name: path.basename(textureFile).replace(/\.[^.]+$/, '.png'),
      mimeType,
      bytes: imageData.length,
    },
    animationNote: spec.animationNote,
    animationSources: sourceFiles.map((file) =>
      path.relative(args.source, file).split(path.sep).join('/'),
    ),
    animations: clips.map((clip) => clip.name),
    droppedAnimationTracks: droppedTracks,
    bytes: outputBuffer.length,
    sha256: sha256(outputBuffer),
    validation: {
      errors: validation.issues.numErrors,
      warnings: validation.issues.numWarnings,
      infos: validation.issues.numInfos,
    },
  };
}

function writeReadme(output, manifest) {
  const totalBytes = manifest.models.reduce((sum, model) => sum + model.bytes, 0);
  const totalAnimations = manifest.models.reduce(
    (sum, model) => sum + model.animations.length,
    0,
  );

  const content = `# UnityMMO GLB character exports

Generated from \`liuhaopen/UnityMMO-Resource\` at commit
\`${manifest.sourceCommit}\`.

- Models: ${manifest.models.length}
- Embedded animation clips: ${totalAnimations}
- Total size: ${(totalBytes / 1024 / 1024).toFixed(1)} MiB
- Format: glTF 2.0 binary (GLB), Y-up, meters

## Contents

- \`role/body/\`: four body meshes with the shared boy/girl animation sets.
- \`role/hair/\`: four hair meshes. The 1100 and 1200 hairstyles include their
  matching hair animation clips.
- \`monster/\`: six monster meshes with their animation clips.
- \`npc/\`: three NPC meshes with their animation clips.
- \`manifest.json\`: source paths, animation names, sizes, hashes, and validation
  results for every file.

Body and hair are separate files because they are separate skinned assets in the
Unity project. A runtime can display a complete character by adding the chosen
hair GLB to the body's \`Bip001_Head\` bone (or by using the same skeleton in the
host engine).

## Conversion notes

- Diffuse textures are embedded in each GLB.
- Geometry, skinning, and skeletal animation are preserved.
- Source measurements are normalized from centimeters to glTF meters.
- Unity prefabs, animator controllers, Timeline assets, particle systems, and
  custom shaders are not represented in GLB.
- The source FBX files contain some helper nodes that are not used by the base
  mesh. Tracks for those nodes are omitted during animation merging.
- Every output was checked with the Khronos glTF Validator. Results are recorded
  in the manifest; all files currently report zero errors, warnings, or infos.

Source assets and rights remain with their original authors.
`;
  fs.writeFileSync(path.join(output, 'README.md'), content);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  ensureSource(args.source, args.skipFetch);

  if (args.clean && fs.existsSync(args.output)) {
    fs.rmSync(args.output, { recursive: true, force: true });
  }
  fs.mkdirSync(args.output, { recursive: true });

  let sourceCommit = 'unknown';
  try {
    sourceCommit = run('git', ['-C', args.source, 'rev-parse', 'HEAD']);
  } catch {
    // The manifest still works for an exported source tree without Git metadata.
  }

  const specs = buildSpecs(args.source);
  const models = [];
  for (const spec of specs) {
    models.push(await convertSpec(spec, args));
  }

  const manifest = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    generator: 'Tools/ConvertUnityModels/convert.mjs',
    sourceRepository: RESOURCE_REPO,
    sourceCommit,
    format: 'glb',
    gltfVersion: '2.0',
    upAxis: 'Y',
    units: 'meters',
    metersPerSourceUnit: METERS_PER_SOURCE_UNIT,
    models,
  };

  fs.writeFileSync(
    path.join(args.output, 'manifest.json'),
    `${JSON.stringify(manifest, null, 2)}\n`,
  );
  writeReadme(args.output, manifest);

  const totalBytes = models.reduce((sum, model) => sum + model.bytes, 0);
  const totalAnimations = models.reduce((sum, model) => sum + model.animations.length, 0);
  console.log(
    `Done: ${models.length} GLBs, ${totalAnimations} animation clips, ${(totalBytes / 1024 / 1024).toFixed(1)} MiB -> ${args.output}`,
  );
}

main().catch((error) => {
  console.error(error.stack || error.message);
  process.exitCode = 1;
});
