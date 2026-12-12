// electron-builder config. Artifact names use the x.xx.xxx display version.
const { display, parse } = require('./scripts/version.cjs')
const pkg = require('./package.json')

const ver = display(parse(pkg.version))

/** @type {import('electron-builder').Configuration} */
module.exports = {
  appId: 'io.github.shine96.agentsteam',
  productName: 'AgentsTeam',
  copyright: 'Copyright © 2026 shine96',
  directories: { output: 'release', buildResources: 'build' },
  files: ['out/**', 'package.json', '!**/*.map'],
  artifactName: `\${productName}-${ver}-\${os}-\${arch}.\${ext}`,
  mac: {
    category: 'public.app-category.developer-tools',
    // zip is what the auto-updater downloads on macOS.
    target: [
      { target: 'dmg', arch: ['arm64', 'x64'] },
      { target: 'zip', arch: ['arm64', 'x64'] }
    ],
    // Unsigned by default; configure CSC_LINK / APPLE_ID secrets to sign & notarize.
    identity: null
  },
  win: { target: [{ target: 'nsis', arch: ['x64', 'arm64'] }] },
  nsis: { oneClick: false, allowToChangeInstallationDirectory: true },
  linux: {
    category: 'Development',
    maintainer: 'shine96 <shine96@users.noreply.github.com>',
    target: ['AppImage', 'deb']
  },
  // Writes app-update.yml and latest*.yml for electron-updater. Uploading is
  // done by the release workflow (builds run with --publish never).
  publish: { provider: 'github', owner: 'shine96', repo: 'AgentsTeam', releaseType: 'prerelease' }
}
