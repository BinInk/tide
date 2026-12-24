import { build } from 'esbuild'
import { createServer } from 'node:http'
import { readFile, writeFile, readdir, mkdir, copyFile } from 'node:fs/promises'
import { basename, extname, join, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
process.chdir(fileURLToPath(new URL('../',import.meta.url)))
const serve=process.argv.includes('--serve')
const types={'.webp':'image/webp','.ttf':'font/ttf','.bin':'application/octet-stream','.mp3':'audio/mpeg'}
const read=path=>readFile(path,'utf8')
const files=new Map()
const licenses=['LICENSE','node_modules/three/LICENSE','art/fonts/ma-shan-zheng-OFL.txt','art/sound/CREDITS.txt']
for(const name of (await readdir('art',{recursive:true})).sort()){
  const mime=types[extname(name)]
  if(!mime)continue
  const key=basename(name),path=join('art',name).split(sep).join('/')
  if(files.has(key))throw new Error('Two assets have the same name: '+key)
  files.set(key,{path,mime})
}
async function compile(){
  const result=await build({
    entryPoints:['src/tide/game.ts'],bundle:true,target:['es2020','safari16'],legalComments:'inline',
    minify:!serve,format:'iife',write:false,define:{'__DEV__':String(serve)}
  })
  return result.outputFiles[0].text.replaceAll('</script','<\\/script')
}
async function page(js,standalone){
  const assets={}
  for(const [name,{path,mime}] of files)
    assets[name]=standalone?'data:'+mime+';base64,'+(await readFile(path)).toString('base64'):path
  const css=(await read('src/tide/style.css')).replace(/asset\(([^)]+)\)/g,(_,key)=>'url("'+assets[key]+'")')
  const notices=(await Promise.all(licenses.map(read))).join('\n\n')
  return (await read('src/tide/ui.html'))
    .replace('/*style*/',()=>css)
    .replace('/*assets*/',()=>JSON.stringify(Object.fromEntries(Object.entries(assets).filter(([key])=>!key.endsWith('.ttf')))))
    .replace('/*app*/',()=>js)
    .replace('<!--notices-->',()=>'<!--\n'+notices+'\n-->')
}
if(serve){
  const port=Number(process.env.PORT||4176)
  const paths=new Map([...files.values()].map(f=>[f.path,f.mime]))
  createServer(async(req,res)=>{
    try{
      const path=new URL(req.url,'http://localhost').pathname.slice(1)
      res.setHeader('Cache-Control','no-store')
      if(path==='watch'){
        res.writeHead(302,{Location:'watch/'}).end()
      }else if(path==='watch/'||path==='watch/index.html'){
        res.setHeader('Content-Type','text/html; charset=utf-8')
        res.end(await readFile('src/watch.html'))
      }else if(path==='docs/tide-cove.jpg'){
        res.setHeader('Content-Type','image/jpeg')
        res.end(await readFile(path))
      }else if(['','index.html','tide.html'].includes(path)){
        res.setHeader('Content-Type','text/html; charset=utf-8')
        res.end(await page(await compile(),false))
      }else if(paths.has(path)){
        res.setHeader('Content-Type',paths.get(path))
        res.end(await readFile(path))
      }else{
        res.writeHead(404);res.end()
      }
    }catch(e){console.error(e);res.writeHead(500);res.end('Build failed')}
  }).listen(port,'127.0.0.1',()=>console.log('Tide · http://127.0.0.1:'+port))
}else{
  const js=await compile()
  const offline=await page(js,true)
  await writeFile('冲浪.html',offline)
  await writeFile('index.html',offline)
  await mkdir('dist',{recursive:true})
  for(const {path} of files.values()){
    const target=join('dist',path)
    await mkdir(join(target,'..'),{recursive:true})
    await copyFile(path,target)
  }
  await copyFile('docs/share.jpg','dist/share.jpg')
  await mkdir('dist/watch',{recursive:true})
  await mkdir('dist/docs',{recursive:true})
  await copyFile('src/watch.html','dist/watch/index.html')
  await copyFile('docs/tide-cove.jpg','dist/docs/tide-cove.jpg')
  await writeFile('dist/.nojekyll','')
  await writeFile('dist/index.html',await page(js,false))
  console.log('Tide · dist/ · '+files.size+' assets · 冲浪.html · '+(Buffer.byteLength(offline)/1048576).toFixed(2)+' MiB')
}
