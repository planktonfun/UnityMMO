# UnityMMO FBX to GLB converter

Converts the character, monster, and NPC FBX assets from
[`UnityMMO-Resource`](https://github.com/liuhaopen/UnityMMO-Resource) into animated
GLB files. It uses Three.js for FBX parsing and glTF export, so neither Unity nor
Blender is required.

## Requirements

- Node.js 20 or newer
- npm
- Git (only needed when the resource checkout must be fetched)

## Install

```bash
cd Tools/ConvertUnityModels
npm install
```

## Convert

From the repository root:

```bash
node Tools/ConvertUnityModels/convert.mjs
```

The command fetches a sparse `UnityMMO-Resource` checkout into
`.cache/UnityMMO-Resource` when it is missing, then writes the GLBs to
`Exports/GLB/Characters`.

To use an existing resource checkout or a different destination:

```bash
node Tools/ConvertUnityModels/convert.mjs \
  --source /path/to/UnityMMO-Resource \
  --output /path/to/glb-output \
  --clean
```

Use `--skip-fetch` to fail instead of cloning when the source checkout is absent.

## Validate

```bash
node Tools/ConvertUnityModels/validate.mjs Exports/GLB/Characters
```

## Output mapping

| Source | Output | Animations |
| --- | --- | --- |
| `role/body/body_1100` | `role/body/body_1100.glb` | Shared boy set |
| `role/body/body_1101` | `role/body/body_1101.glb` | Shared boy set |
| `role/body/body_1200` | `role/body/body_1200.glb` | Shared girl set |
| `role/body/body_1201` | `role/body/body_1201.glb` | Shared girl set |
| `role/hair/hair_1100` | `role/hair/hair_1100.glb` | Matching hair set |
| `role/hair/hair_1101` | `role/hair/hair_1101.glb` | None in source |
| `role/hair/hair_1200` | `role/hair/hair_1200.glb` | Matching hair set |
| `role/hair/hair_1201` | `role/hair/hair_1201.glb` | None in source |
| `monster/monster_2000` … `2005` | `monster/monster_<id>.glb` | Matching monster set |
| `npc/npc_3000` … `3002` | `npc/npc_<id>.glb` | Matching NPC set |

## Limitations

- GLB does not encode Unity prefabs, Animator controllers, Timeline assets,
  particle systems, or custom shader graphs.
- Body and hair remain separate skinned assets, matching the source project.
- The converter uses the diffuse image stored beside each FBX and embeds it in
  the GLB. Normal maps and other material channels are not inferred.
- Source FBX measurements are normalized from centimeters to glTF meters.
- The source FBX files include helper nodes that are not part of the base mesh.
  Animation tracks for those nodes are omitted.
