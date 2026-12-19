const el=id=>document.getElementById(id)
const url='https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/9217f5db79a29953eb74d5343926648285ec7e67/qwen2.5-0.5b-instruct-q4_k_m.gguf'
const file='./wake-q4.gguf',bytes=491400032
let engine,job,cached=false,revision=0
const report=t=>el('state').textContent=t
const storage=()=>caches.open('wake-qwen-1')
function label(){
 el('generate').textContent=job?'Stop · 중지':cached?'Generate reply · 답장 생성':'Download & write · 491 MB'
 el('forget').hidden=!cached||!!job
}
async function load(signal){
 if(engine)return engine
 const cache=await storage()
 let result=await cache.match(file)
 if(!result){
  const response=await fetch(url,{signal,credentials:'omit',referrerPolicy:'no-referrer'})
  if(!response.ok||!response.body)throw Error('Download failed. Check Wi-Fi and try again.')
  const reader=response.body.getReader()
  let count=0
  const stream=new ReadableStream({
   async pull(ctrl){
    const {done,value}=await reader.read()
    if(done){
     if(count!==bytes)ctrl.error(Error('Incomplete file. Retry on Wi-Fi.'))
     else ctrl.close()
     return
    }
    count+=value.byteLength
    report('Downloading · '+Math.floor(count/bytes*100)+'% · Keep this tab open')
    ctrl.enqueue(value)
   },cancel(){return reader.cancel()}
  })
  await cache.put(file,new Response(stream,{headers:{'Content-Type':'application/octet-stream'}}))
  result=await cache.match(file)
 }
 const blob=await result.blob()
 if(blob.size!==bytes){await cache.delete(file);cached=false;throw Error('File incomplete. Download again.')}
 cached=true
 signal.throwIfAborted()
 report('Loading on device · This can take a minute…')
 const {Wllama}=await import('./runtime.js')
 const llm=new Wllama({'single-thread/wllama.wasm':new URL('./wllama.wasm',location.href).href},{suppressNativeLog:true})
 try{await llm.loadModel([blob],{n_ctx:1024,n_batch:64,n_threads:1})}
 catch(e){try{await llm.exit()}catch{}throw e}
 engine=llm
 return llm
}
function specialRequest(text,ko){
 const topics=[
  [/cake|케이[크켁]|케익/i,'bringing a cake on board','케이크 반입'],
  [/catering|food|meal|음식|식사|케이터링/i,'food and catering arrangements','식사와 음식 반입'],
  [/pet\b|dog\b|반려|강아지/i,'bringing a pet','반려동물 동반'],
  [/decorat|풍선|장식/i,'decorating the yacht','선상 장식'],
  [/refund|cancel|취소|환불/i,'the cancellation and refund terms','취소 및 환불 조건'],
  [/pick.?up|transfer|픽업|송영/i,'pickup arrangements','픽업'],
  [/wheelchair|휠체어/i,'wheelchair access','휠체어 접근성']
 ].filter(([re])=>re.test(text)).map(row=>row[ko?2:1])
 if(!topics.length)return ''
 return (ko?topics.join(', ')+' 관련 사항은 선박마다 다를 수 있어 담당자 확인이 필요합니다.':'We’ll need to check with the crew about '+topics.join(' and ')+'.')+'\n\n'
}
function facts(g,h,ko){
 const q=quote({guests:g,hours:h})
 if(!q.options){
  if(!ko)return q.reply
  if(!g||!h)return [!g&&'전체 탑승 인원',!h&&'희망 대여 시간'].filter(Boolean).join(' 및 ')+'을 알려주시면 견적을 안내해 드릴게요.'
  return '요청하신 조건은 정원과 대여 시간 확인이 필요해요. 확인 후 견적을 안내해 드리겠습니다.'
 }
 const list=q.options.map(y=>y.name+' · AED '+y.total.toLocaleString('en-US')).join('\n')
 return ko?g+'명, '+h+'시간 기준 예상 기본요금입니다.\n'+list+'\n\n출항 날짜와 두바이 현지 시각을 확인해 주시면 예약 가능 여부와 세금, 추가 비용을 확인해 드릴게요. 아직 예약이 확정된 상태는 아닙니다.':
 'For '+g+' guests and '+h+' hours, our estimated base rates are:\n'+list+'\n\nPlease confirm the date and Dubai departure time so we can check availability, taxes and extras. No booking has been made.'
}
async function generate(){
 if(job){job.abort();report('Stopping…');return}
 const text=el('source').value.trim()
 if(!text){report('Enter a guest enquiry first.');return}
 const ko=el('language').value==='ko'||(el('language').value==='auto'&&/[가-힣]/.test(text))
 const g=+el('guests').value,h=+el('hours').value
 const version=revision
 job=new AbortController()
 const signal=job.signal
 label();reset();el('approve').disabled=true
 report('Preparing model…')
 try{
  const llm=await load(signal)
  signal.throwIfAborted()
  report('Reading locally · Keep this tab open…')
  const guest=text.slice(0,280).replace(/[<>|]/g,' ').replace(/\d+\s*(?:guests?|people|hours?|hrs?|pax|명|시간|시|일|월|분|am|pm)?/gi,' ').replace(/\s+/g,' ')
  const instruction=ko?'요트 대여 고객의 요청에 감사하는 자연스러운 한국어 한 문장만 작성하세요. 가격과 숫자는 생략하세요.':'Write one friendly sentence thanking the guest for their specific yacht enquiry. No numbers, prices or promises.'
  const start=ko?'안녕하세요! ':'Thanks for reaching out about '
  const prompt='<|im_start|>system\n'+instruction+'<|im_end|>\n<|im_start|>user\n'+guest+'<|im_end|>\n<|im_start|>assistant\n'+start.trimEnd()
  let n=0
  const output=await llm.createCompletion(prompt,{nPredict:ko?55:35,abortSignal:signal,sampling:{temp:0.25,top_p:0.85,repeat_penalty:1.08},onNewToken(token,piece,current,ctl){
    if(++n%4===0&&!signal.aborted)report('Writing on device · '+n+' tokens')
    if(/[.!。！\n]/.test(current))ctl.abortSignal()
  }})
  signal.throwIfAborted()
  if(version!==revision)return
  const opening=output.trim()?start+output.trim():''
  if(!opening||opening.length>240||/[0-9$<>]|AED|confirm(ed)?|available|guarantee|included|complimentary|discount|확정|보장|할인|무료|가능합니다|포함|[一-鿿]/i.test(opening)||ko!==/[가-힣]/.test(opening)) {
   report('Draft needs another try. Existing text kept. · 다시 생성해 주세요.')
   return
  }
  el('reply').value=opening+'\n\n'+specialRequest(text,ko)+facts(g,h,ko)
  reset();report('Generated on this device · Check all details before sharing.')
 }catch(e){
  console.warn(e.name,e.message)
  report(signal.aborted?'Stopped. Draft unchanged.':e.name==='QuotaExceededError'?'Free up storage and retry.':'Could not load or run AI. Check Wi-Fi and free memory. Basic reply still works.')
 }finally{job=null;el('approve').disabled=false;label()}
}
el('generate').onclick=generate
el('forget').onclick=async()=>{
 if(job)return
 await caches.delete('wake-qwen-1')
 location.reload()
}
function invalidate(){revision++;if(job)job.abort();else report(cached?'Model saved · Ready on device':'Use Wi-Fi for the first download.')}
for(const id of ['source','hours','guests','reply','language'])el(id).addEventListener('input',invalidate)
el('controls').addEventListener('click',e=>{if(e.target.closest('button'))invalidate()})
el('clear').addEventListener('click',invalidate)
el('basic').onclick=()=>{invalidate();render()}
if(window.caches&&window.WebAssembly){
 storage().then(c=>c.match(file)).then(r=>{cached=!!r;label();if(cached&&!job)report('Model saved · Ready on device')}).catch(()=>report('Browser storage unavailable.'))
}else{el('generate').disabled=true;report('Local AI requires HTTPS and browser storage.')}
