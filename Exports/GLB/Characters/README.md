# UnityMMO GLB character exports

Generated from `liuhaopen/UnityMMO-Resource` at commit
`4cff5019fb05532a15d2e21c8dbeb18feb6bd9d2`.

- Models: 17
- Embedded animation clips: 205
- Total size: 42.2 MiB
- Format: glTF 2.0 binary (GLB), Y-up, meters

## Contents

- `role/body/`: four body meshes with the shared boy/girl animation sets.
- `role/hair/`: four hair meshes. The 1100 and 1200 hairstyles include their
  matching hair animation clips.
- `monster/`: six monster meshes with their animation clips.
- `npc/`: three NPC meshes with their animation clips.
- `manifest.json`: source paths, animation names, sizes, hashes, and validation
  results for every file.

Body and hair are separate files because they are separate skinned assets in the
Unity project. A runtime can display a complete character by adding the chosen
hair GLB to the body's `Bip001_Head` bone (or by using the same skeleton in the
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
