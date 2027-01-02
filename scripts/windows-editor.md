# Windows editor update

Run from the root of a clean Windows checkout with Node.js and the .NET Framework 4.x tools. Use a disposable build directory. Keep both generated helper executables together with their source and manifests. The existing checked-in executables predate the editor update.

~~~powershell
git apply --check scripts/windows-editor.patch
if ($LASTEXITCODE) { throw 'Check the native source revision' }
git apply scripts/windows-editor.patch
if ($LASTEXITCODE) { throw 'Native patch failed' }
node scripts/build-desktop-host.cjs
if ($LASTEXITCODE) { throw 'Desktop helper failed' }
node scripts/build-system-host.cjs
if ($LASTEXITCODE) { throw 'System helper failed' }
node --test --test-isolation=none tests/metis-document-native.test.cjs tests/metis-writing.test.cjs tests/desktop-bridge.test.cjs tests/system-controls.test.cjs
if ($LASTEXITCODE) { throw 'Verification failed' }
~~~

The patch applies once. Build scripts regenerate both integrity manifests, compile and exercise both helpers. Package only after both pass. No credentials or live desktop access are required for these checks.
