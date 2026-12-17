"""TREMPE - rebuild every GLB from scratch, verify, render previews.

    "C:\\Program Files\\Blender Foundation\\Blender 5.2\\blender.exe" -b --factory-startup --python C:\\trempe\\blender\\build_all.py
    (append  -- nopreview  to skip the preview renders)

Each step runs in its own fresh Blender process (no state or material-name leaks between files):
  armure.py      -> public/assets/models/armure.glb
  armes.py       -> public/assets/models/armes.glb
  armes2.py      -> public/assets/models/armes2.glb
  cathedrale.py  -> public/assets/models/cathedrale.glb
  verifier.py    -> parses the GLBs, checks the spec, writes armure.json, rest-pose intersection report
  apercu.py      -> blender/preview_armure.png, preview_pieces.png, preview_armes.png, preview_armes2.png,
                    preview_cathedrale.png
Then (from C:\\trempe):  node scripts/optimiser-modeles.mjs   -> public/assets/models/opt/*.glb (meshopt)
"""
import sys; sys.dont_write_bytecode = True
import bpy, os, sys, subprocess, time

HERE = os.path.dirname(os.path.abspath(__file__))
EXE = bpy.app.binary_path
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []

steps = [('armure.py', []), ('armes.py', []), ('armes2.py', []), ('cathedrale.py', []), ('verifier.py', [])]
if 'nopreview' not in argv:
    steps += [('apercu.py', ['--', 'knight']), ('apercu.py', ['--', 'pieces']),
              ('apercu.py', ['--', 'armes']), ('apercu.py', ['--', 'armes2']), ('apercu.py', ['--', 'cathedrale'])]

t0 = time.time()
for script, args in steps:
    cmd = [EXE, '-b', '--factory-startup', '--python-exit-code', '1', '--python', os.path.join(HERE, script)] + args
    print('[build_all] >>>', script, ' '.join(args), flush=True)
    r = subprocess.run(cmd, capture_output=True, text=True, encoding='utf8', errors='replace')
    for line in r.stdout.splitlines():
        if '[trempe]' in line or 'Error' in line or 'Traceback' in line:
            print('   ', line, flush=True)
    if r.returncode != 0:
        print(r.stdout[-4000:])
        print(r.stderr[-4000:])
        print('[build_all] FAILED at', script)
        sys.exit(1)
print('[build_all] done in %.0f s' % (time.time() - t0))
