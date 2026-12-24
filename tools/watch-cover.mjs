import { readFile, writeFile } from 'node:fs/promises'

const photo = await readFile(new URL('../docs/tide-cove.jpg', import.meta.url))
const cover = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="2376" height="1080" viewBox="0 0 2376 1080" role="img" aria-labelledby="label">
  <title id="label">播放《听潮 · 日落开关》4K60 原片</title>
  <defs>
    <linearGradient id="glass" x1="0" y1="0" x2="0.25" y2="1">
      <stop stop-color="#0e3044" stop-opacity=".52"/>
      <stop offset="1" stop-color="#061d31" stop-opacity=".73"/>
    </linearGradient>
    <filter id="shadow" x="-50%" y="-50%" width="200%" height="200%">
      <feGaussianBlur stdDeviation="21"/>
    </filter>
  </defs>
  <image width="2376" height="1080" xlink:href="data:image/jpeg;base64,${photo.toString('base64')}"/>
  <g transform="translate(1188 540)">
    <circle cy="10" r="130" fill="#082138" opacity=".23" filter="url(#shadow)"/>
    <circle r="130" fill="url(#glass)" stroke="#fff" stroke-opacity=".94" stroke-width="5"/>
    <path d="M-35-51Q-35-65-22-58L65-8Q78 0 65 8L-22 58Q-35 65-35 51Z" fill="white"/>
  </g>
</svg>
`
await writeFile(new URL('../docs/tide-play.svg', import.meta.url), cover)

