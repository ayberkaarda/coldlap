# Version report

Checked on 2026-12-23 on Windows 11 and Ubuntu 24.04. Both sets were resolved together and are locked in `uv.lock` and `playground/pnpm-lock.yaml`.

Every package of the planned set resolves at the planned version. PyTorch is `2.16.0+cpu`, and no GPU package is in the lock file.

The browser uses ONNX Runtime 1.31.1 and Python 1.32.0. The difference is on purpose: these are the current versions of the two packages. The export tests compare their outputs.

Companions that were added:

| Package | Version | Needed by |
|---|---|---|
| @eslint/js | 10.0.1 | eslint |
| @types/node, @types/react, @types/react-dom | 26.6.12, 19.3.4, 19.3.0 | TypeScript |
| @fontsource-variable/archivo | 5.3.1 | the approved design; OFL-1.1 |
| uv_build | 0.13.9 | the Python package |
| pip-audit | 2.10.1 | CI only |
| just | 1.60.0 | the commands of both languages |

## Accepted advisories

| Advisory | Package | Why it is accepted |
|---|---|---|
| CVE-2026-137940 | pillow 13.0.0, needed by TensorBoard | An integer division in `ImageMath` can crash on a crafted image. Nothing here opens images or calls `ImageMath`, and no fixed version exists yet. Remove the exception as soon as there is one |
