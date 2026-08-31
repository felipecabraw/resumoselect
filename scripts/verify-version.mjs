import { readFile } from 'node:fs/promises'

const root = new URL('../', import.meta.url)
const read = (path) => readFile(new URL(path, root), 'utf8')
const fail = (message) => {
  console.error(`Version check failed: ${message}`)
  process.exitCode = 1
}

const args = process.argv.slice(2)
const stableOnly = args.includes('--stable')
const tagIndex = args.indexOf('--tag')
const expectedTag = tagIndex >= 0 ? args[tagIndex + 1] : undefined

const [packageJsonText, packageLockText, cargoToml, cargoLock, tauriConfigText, changelogText] = await Promise.all([
  read('package.json'),
  read('package-lock.json'),
  read('src-tauri/Cargo.toml'),
  read('src-tauri/Cargo.lock'),
  read('src-tauri/tauri.conf.json'),
  read('CHANGELOG.md'),
])

const packageJson = JSON.parse(packageJsonText)
const packageLock = JSON.parse(packageLockText)
const tauriConfig = JSON.parse(tauriConfigText)
const cargoTomlVersion = cargoToml.match(/^version\s*=\s*"([^"]+)"/m)?.[1]
const cargoPackage = cargoLock.match(/\[\[package\]\]\s*\r?\nname = "resumoselect"\s*\r?\nversion = "([^"]+)"/m)?.[1]

const versions = new Map([
  ['package.json', packageJson.version],
  ['package-lock.json', packageLock.version],
  ['package-lock.json root package', packageLock.packages?.['']?.version],
  ['src-tauri/Cargo.toml', cargoTomlVersion],
  ['src-tauri/Cargo.lock', cargoPackage],
  ['src-tauri/tauri.conf.json', tauriConfig.version],
])
const version = packageJson.version

for (const [source, candidate] of versions) {
  if (candidate !== version) fail(`${source} contains ${candidate ?? 'no version'}, expected ${version}`)
}

if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(version)) {
  fail(`${version} is not a supported semantic version`)
}
if (!changelogText.includes(`## [${version}]`)) {
  fail(`CHANGELOG.md has no release entry for ${version}`)
}
if (stableOnly && version.includes('-')) {
  fail(`${version} is a prerelease; the stable /releases/latest channel requires x.y.z without a prerelease suffix`)
}
if (expectedTag && expectedTag !== `v${version}`) {
  fail(`tag ${expectedTag} does not match v${version}`)
}

if (!process.exitCode) console.log(`Versions are consistent: ${version}`)
