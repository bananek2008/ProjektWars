import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const root = path.resolve(process.cwd());
const assets = path.join(root, 'assets');
const source = path.join(assets, 'projectwars-icon.svg');
if (!fs.existsSync(source)) throw new Error('Missing assets/projectwars-icon.svg');
const svg = fs.readFileSync(source);
await fs.promises.mkdir(assets, { recursive: true });
const icon = await sharp(svg).resize(1024, 1024).png().toBuffer();
await fs.promises.writeFile(path.join(assets, 'icon.png'), icon);
await fs.promises.writeFile(path.join(assets, 'adaptive-icon.png'), icon);
const splashIcon = await sharp(svg).resize(640, 640).png().toBuffer();
await sharp({ create: { width: 1242, height: 1242, channels: 4, background: '#07111F' } })
  .composite([{ input: splashIcon, left: 301, top: 301 }])
  .png()
  .toFile(path.join(assets, 'splash.png'));
console.log('ProjektWars icon and splash assets prepared.');
