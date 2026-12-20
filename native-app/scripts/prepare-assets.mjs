import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const root = path.resolve(process.cwd());
const assets = path.join(root, 'assets');
const source = path.join(assets, 'projectwars-icon.svg');
if (!fs.existsSync(source)) throw new Error('Missing assets/projectwars-icon.svg');
const svg = fs.readFileSync(source);
await fs.promises.mkdir(assets, { recursive: true });
await sharp(svg).resize(1024, 1024).png().toFile(path.join(assets, 'icon.png'));
await sharp(svg).resize(1024, 1024).png().toFile(path.join(assets, 'adaptive-icon.png'));
const splashSvg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1242" height="1242" viewBox="0 0 1242 1242"><rect width="1242" height="1242" fill="#07111F"/><image href="data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64') + '" width="650" height="650" x="296" y="296"/></svg>');
await sharp(splashSvg).png().toFile(path.join(assets, 'splash.png'));
console.log('ProjektWars icon assets prepared.');
