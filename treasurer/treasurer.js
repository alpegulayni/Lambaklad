(() => {
const today=()=>todayDate(new Date());
const money=n=>new Intl.NumberFormat('en-PH',{style:'currency',currency:'PHP'}).format(Number(n)||0);
const kg=n=>Number(n||0).toLocaleString('en-PH',{maximumFractionDigits:2})+' kg';
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const seed={fishTypes:[],operations:[],allocations:[],releases:[],payments:[]};
const masterlistMembers=(window.GUFA_SCHEDULE?.members||[]).filter(m=>['active','suspended'].includes(String(m.status||'Active').toLowerCase()));
const memberName=m=>[m.firstName,m.lastName].filter(Boolean).join(' ');
const memberNickname=m=>String(m.nickname||m.NNAME||m.nname||'').trim();
const memberSearchLabel=m=>memberName(m)+(memberNickname(m)?' · '+memberNickname(m):'');
const memberById=id=>masterlistMembers.find(m=>m.id===id);
const memberByName=name=>masterlistMembers.find(m=>memberName(m).toLowerCase()===String(name||'').toLowerCase());
const boseroIdOf=record=>record.boseroId||memberByName(record.bosero)?.id||('legacy:'+String(record.bosero||'').toLowerCase());
const boseroLabel=id=>memberById(id)?.firstName ? memberName(memberById(id)) : String(id||'').replace(/^legacy:/,'');
const boseroActivityName=record=>{const member=memberById(boseroIdOf(record));return member?(memberNickname(member)||member.firstName||memberName(member)):String(record.bosero||'Bosero')};
const dataStore=window.GUFATreasurerData;
if(!dataStore)throw new Error('GFMS data provider failed to load.');
let db=structuredClone(seed);
let fishCameraStream=null;
// Declare camera element bindings before any navigation or lifecycle callbacks can run.
let fishCamera=null,fishCameraStart=null,fishCameraScan=null,fishCameraStop=null,fishCameraPlaceholder=null;
let storageReady=false;
function setStorageStatus(label,error=''){
  const pill=document.querySelector('.storage-pill');
  if(pill){pill.textContent=label;}
  if(pill){pill.title=error||'Data is stored in this browser on this device.';pill.classList.toggle('storage-error',!!error)}
}
function lockDataEntry(){
  document.querySelectorAll('.page form input,.page form select,.page form textarea,.page form button,.page [data-go],#export-backup').forEach(control=>{control.disabled=true});
}
function load(){return dataStore.load(seed)}
async function save(){
  if(!storageReady){toast('Saving is disabled because local storage is not ready. Do not enter new records.');return false}
  try{
    await dataStore.save(db);
    setStorageStatus('ALL CHANGES SAVED');
    render();
    return true;
  }catch(error){
    storageReady=false;
    console.error('GFMS save failed:',error);
    setStorageStatus('SAVE FAILED',error?.message||'Browser storage write failed.');
    lockDataEntry();
    toast(error?.message||'Unable to save data. Your changes may not be stored.');
    return false;
  }
}
function toast(s){const t=document.getElementById('toast');t.textContent=s;t.classList.add('show');setTimeout(()=>t.classList.remove('show'),2400)}
function options(items,selected=''){return items.map(x=>'<option value="'+esc(x.id)+'" '+(x.id===selected?'selected':'')+'>'+esc(x.name)+'</option>').join('')}
function fishById(id){return db.fishTypes.find(x=>x.id===id)}
function opById(id){return db.operations.find(x=>x.id===id)}
function fishShareBreakdown(line){const max=line.kg*.2,barangay=line.barangayShareKg===undefined?max:Math.max(0,Math.min(max,Number(line.barangayShareKg)||0)),maintenance=line.maintenanceShareKg===undefined?max:Math.max(0,Math.min(max,Number(line.maintenanceShareKg)||0));return{barangay,maintenance,bosero:Math.max(0,line.kg-barangay-maintenance),max};}
function remaining(opId,fishId){const a=db.allocations.find(x=>x.operationId===opId&&x.fishId===fishId);if(!a)return 0;const used=db.releases.filter(x=>x.operationId===opId&&x.fishId===fishId).reduce((s,x)=>s+x.kg,0);return Math.max(0,(a.setForSaleKg??a.availableKg??0)-used)}
function availableForFish(fishId){return db.allocations.reduce((s,a)=>s+(a.fishId===fishId?remaining(a.operationId,fishId):0),0)}
function boseroUtangRows(id){const rows=db.releases.filter(x=>x.mode==='utang'&&boseroIdOf(x)===id).slice().sort((a,b)=>new Date(a.createdAt||a.date||0)-new Date(b.createdAt||b.date||0));const paidById=new Map(rows.map(x=>[x.id,(db.payments||[]).flatMap(p=>p.allocations||[]).filter(a=>a.releaseId===x.id).reduce((s,a)=>s+(Number(a.amount)||0),0)]));let legacy=(db.payments||[]).filter(p=>boseroIdOf(p)===id&&!(p.allocations||[]).length).reduce((s,p)=>s+(Number(p.amount)||0),0);for(const row of rows){const remaining=Math.max(0,(Number(row.total)||0)-(paidById.get(row.id)||0)),used=Math.min(remaining,legacy);paidById.set(row.id,(paidById.get(row.id)||0)+used);legacy-=used;}return rows.map(x=>({...x,paidAmount:Math.min(Number(x.total)||0,paidById.get(x.id)||0),balance:Math.max(0,(Number(x.total)||0)-(paidById.get(x.id)||0))})).filter(x=>x.balance>0.009)}function outstanding(id){return boseroUtangRows(id).reduce((s,x)=>s+x.balance,0)}
function cashCollected(){return db.releases.filter(x=>x.mode==='sale').reduce((s,x)=>s+x.paid,0)+db.payments.reduce((s,x)=>s+x.amount,0)}
const pageTitles={dashboard:'GFMS Dashboard',catch:'Fish Catch',inventory:'Sale Allocation',sales:'Fish Sales & Utang',bosero:'Bosero Accounts','fish-types':'Fish Types & Prices',reports:'Financial Reports'};
const routeNames={dashboard:'',catch:'catch',inventory:'inventory',sales:'sales',bosero:'bosero','fish-types':'fish-types',reports:'reports'};
const treasurerPath=(()=>{const path=location.pathname;const marker='/treasurer/';const at=path.indexOf(marker);return at>=0?path.slice(0,at+marker.length):'/treasurer/'})();
function pageFromPath(){const tail=location.pathname.slice(treasurerPath.length).split('/').filter(Boolean)[0]||'dashboard';return Object.keys(routeNames).find(key=>routeNames[key]===tail)||'dashboard'}
function nav(page,updateUrl=true){
  const menu=document.getElementById('main-menu');
  const target=Object.prototype.hasOwnProperty.call(pageTitles,page)?page:'dashboard';
  if(target!=='fish-types')stopFishCamera();
  document.querySelectorAll('.page').forEach(section=>section.classList.toggle('active',section.id==='page-'+target));
  menu.value=target;
  syncMenuDropdown();
  document.getElementById('page-title').textContent=pageTitles[target];
  if(updateUrl){const next=treasurerPath+(routeNames[target]?routeNames[target]+'/':'');if(location.pathname!==next)history.pushState({page:target},'',next)}
  if(target==='reports')renderReport();
}
const mainMenu=document.getElementById('main-menu');
const menuOptions=[...mainMenu.options].map(option=>({value:option.value,label:option.textContent}));
const menuWrap=document.createElement('div');
menuWrap.className='menu-dropdown';
menuWrap.innerHTML='<button type="button" class="menu-dropdown-trigger" aria-haspopup="listbox" aria-expanded="false"><span class="menu-dropdown-current"></span><span class="menu-dropdown-chevron" aria-hidden="true">⌄</span></button><div class="menu-dropdown-list" role="listbox" hidden></div>';
mainMenu.insertAdjacentElement('afterend',menuWrap);
mainMenu.classList.add('menu-select-native-hidden');
const menuTrigger=menuWrap.querySelector('.menu-dropdown-trigger');
const menuCurrent=menuWrap.querySelector('.menu-dropdown-current');
const menuList=menuWrap.querySelector('.menu-dropdown-list');
menuList.innerHTML=menuOptions.map(option=>'<button type="button" class="menu-dropdown-option" role="option" data-value="'+esc(option.value)+'">'+esc(option.label)+'</button>').join('');
function syncMenuDropdown(){
  const selected=menuOptions.find(option=>option.value===mainMenu.value)||menuOptions[0];
  menuCurrent.textContent=selected.label;
  menuList.querySelectorAll('.menu-dropdown-option').forEach(option=>{
    const active=option.dataset.value===selected.value;
    option.classList.toggle('active',active);
    option.setAttribute('aria-selected',String(active));
  });
}
function closeMenuDropdown(){menuList.hidden=true;menuTrigger.setAttribute('aria-expanded','false')}
menuTrigger.addEventListener('click',()=>{
  const opening=menuList.hidden;
  menuList.hidden=!opening;
  menuTrigger.setAttribute('aria-expanded',String(opening));
});
menuList.addEventListener('click',event=>{
  const option=event.target.closest('.menu-dropdown-option');
  if(!option)return;
  const target=Object.prototype.hasOwnProperty.call(routeNames,option.dataset.value)?option.dataset.value:'dashboard';
  const next=treasurerPath+(routeNames[target]?routeNames[target]+'/':'');
  closeMenuDropdown();
  // Use a real route load so the URL, selected menu item, heading and visible page
  // cannot drift apart when Safari restores a cached page or history state.
  if(location.pathname!==next){location.assign(next);return}
  nav(target,false);
});
document.addEventListener('click',event=>{if(!menuWrap.contains(event.target))closeMenuDropdown()});
document.addEventListener('keydown',event=>{if(event.key==='Escape')closeMenuDropdown()});
mainMenu.addEventListener('change',syncMenuDropdown);
syncMenuDropdown();
document.addEventListener('click',e=>{const b=e.target.closest('[data-go]');if(b)nav(b.dataset.go)});
window.addEventListener('popstate',()=>nav(pageFromPath(),false));
window.addEventListener('pageshow',()=>nav(pageFromPath(),false));
function addCatchBatch(container,value=''){const batch=document.createElement('div');batch.className='catch-batch-row';batch.innerHTML='<span class="catch-batch-label">Batch '+(container.children.length+1)+'</span><input class="catch-batch-kg" type="number" min="0.01" step="0.01" placeholder="Batch quantity (kg)" aria-label="Batch quantity in kilograms" required value="'+esc(value)+'"><button type="button" class="icon-button catch-remove-batch" aria-label="Remove batch">×</button>';batch.querySelector('input').addEventListener('input',updateCatchTotal);batch.querySelector('button').addEventListener('click',()=>{batch.remove();[...container.children].forEach((el,i)=>el.querySelector('.catch-batch-label').textContent='Batch '+(i+1));updateCatchTotal()});container.prepend(batch);[...container.children].forEach((el,i)=>el.querySelector('.catch-batch-label').textContent='Batch '+(i+1))}
function addCatchRow(line={fishId:'',batches:['']}){const row=document.createElement('div');row.className='catch-fish-row';row.innerHTML='<div class="catch-fish-heading"><select required><option value="">Select fish type</option>'+options(db.fishTypes,line.fishId)+'</select><button type="button" class="btn btn-outline-light btn-sm catch-add-batch">＋ Add batch</button><button type="button" class="icon-button catch-remove-fish" aria-label="Remove fish type">×</button></div><div class="catch-batches"></div><div class="catch-fish-total">Fish total: <strong>0 kg</strong></div>';const batches=row.querySelector('.catch-batches');(line.batches?.length?line.batches:[line.kg??'']).forEach(value=>addCatchBatch(batches,value));row.querySelector('.catch-add-batch').addEventListener('click',()=>addCatchBatch(batches));row.querySelector('.catch-remove-fish').addEventListener('click',()=>{row.remove();updateCatchTotal()});document.getElementById('catch-lines').append(row);updateCatchTotal()}
function readCatchLines(host){return [...host.querySelectorAll('.catch-fish-row')].map(row=>{const batches=[...row.querySelectorAll('.catch-batch-kg')].map(input=>Number(input.value));return {fishId:row.querySelector('select').value,batches,kg:batches.reduce((sum,value)=>sum+value,0)}})}
function phOperationNameBase(){const parts=new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Manila',month:'short',day:'2-digit',hour:'numeric',hour12:true}).formatToParts(new Date());const get=t=>parts.find(p=>p.type===t)?.value||'';return get('month')+String(Number(get('day')))+' '+get('dayPeriod').toUpperCase()}
function nextOperationName(){const base=phOperationNameBase();const used=db.operations.map(o=>String(o.location||'').trim());if(!used.includes(base))return base;let max=1;const escaped=base.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');const pattern=new RegExp('^'+escaped+'(?: - (\\d+))?$');used.forEach(name=>{const match=name.match(pattern);if(match)max=Math.max(max,match[1]?Number(match[1]):1)});return base+' - '+(max+1)}
function setInitialOperationName(){const input=document.getElementById('catch-location');if(input&&!input.value.trim())input.value=nextOperationName()}
function updateCatchTotal(){const rows=[...document.querySelectorAll('#catch-lines .catch-fish-row')];let sum=0;rows.forEach(row=>{const total=[...row.querySelectorAll('.catch-batch-kg')].reduce((s,input)=>s+(Number(input.value)||0),0);sum+=total;const label=row.querySelector('.catch-fish-total strong');if(label)label.textContent=kg(total)});document.getElementById('catch-total').textContent='Total catch: '+kg(sum)}
document.getElementById('add-catch-row').onclick=()=>addCatchRow();
document.getElementById('catch-form').onsubmit=e=>{e.preventDefault();const lines=readCatchLines(document.getElementById('catch-lines'));if(!lines.length||lines.some(x=>!x.fishId||!x.batches.length||x.batches.some(value=>!(value>0))))return toast('Add at least one valid batch for every fish type.');if(new Set(lines.map(x=>x.fishId)).size!==lines.length)return toast('Add each fish type once, then enter its catch in separate batches.');const op={id:uid(),date:document.getElementById('catch-date').value,location:document.getElementById('catch-location').value,recorder:document.getElementById('catch-recorder').value,remarks:document.getElementById('catch-remarks').value,lines:lines.map(({fishId,kg,batches})=>({fishId,kg,batches})),createdAt:new Date().toISOString()};db.operations.unshift(op);save();e.target.reset();document.getElementById('catch-date').value=today();document.getElementById('catch-location').value='';setInitialOperationName();document.getElementById('catch-lines').innerHTML='';addCatchRow();toast('Fishing operation saved with batch quantities.')};
const GUFA_TEMP_PASSWORD='gufa'; // Temporary client-side password; replace with server-side authentication later.
let activeCatchOperationId=null,activeCatchAction='edit';
function renderCatch(){const host=document.getElementById('catch-history');host.innerHTML=db.operations.length?'<div class="catch-operation-cards">'+db.operations.map(o=>'<article class="catch-operation-card"><header class="catch-operation-card-head"><div><span class="catch-operation-label">Fishing date</span><strong>'+esc(displayDateTime(o))+'</strong></div><div><span class="catch-operation-label">Operation</span><strong>'+esc(o.location)+'</strong></div></header><div class="catch-operation-fish-list">'+o.lines.map(l=>'<section class="catch-operation-fish"><div class="catch-operation-fish-head"><strong>'+esc(fishById(l.fishId)?.name||'Unknown')+'</strong><b>'+kg(l.kg)+'</b></div>'+(l.batches?.length?'<div class="catch-operation-batches">'+l.batches.map((value,i)=>'<span>Batch '+(i+1)+' <strong>'+kg(value)+'</strong></span>').join('')+'</div>':'')+'</section>').join('')+'</div><div class="catch-operation-card-total"><span>Total catch</span><strong>'+kg(o.lines.reduce((s,l)=>s+l.kg,0))+'</strong></div><div class="catch-operation-card-actions"><button type="button" class="catch-edit-button" data-catch-edit="'+esc(o.id)+'">Edit</button><button type="button" class="catch-remove-button" data-catch-remove="'+esc(o.id)+'">Remove</button><a class="catch-allocation-button" href="'+treasurerPath+'inventory/?operationId='+encodeURIComponent(o.id)+'">Sale allocation <span aria-hidden="true">→</span></a></div></article>').join('')+'</div>':empty('No fishing operations recorded yet.');host.querySelectorAll('[data-catch-edit]').forEach(b=>b.addEventListener('click',()=>openCatchProtection(b.dataset.catchEdit,'edit')));host.querySelectorAll('[data-catch-remove]').forEach(b=>b.addEventListener('click',()=>openCatchProtection(b.dataset.catchRemove,'remove')))}
function openCatchProtection(id,action){
 const op=opById(id);if(!op)return;
 activeCatchOperationId=id;activeCatchAction=action;
 const modalEl=document.getElementById('catch-operation-dialog');
 if(!modalEl){toast('Operation editor is unavailable. Refresh and try again.');return}
 if(modalEl.parentElement!==document.body)document.body.appendChild(modalEl);
 const auth=document.getElementById('catch-auth-section'),edit=document.getElementById('catch-edit-section'),remove=document.getElementById('catch-remove-section');
 auth.hidden=action==='edit';edit.hidden=action!=='edit';remove.hidden=true;
 document.getElementById('catch-auth-password').value='';
 document.getElementById('catch-auth-error').textContent='';
 if(action==='edit'){
  document.getElementById('catch-auth-title').textContent='Edit fishing operation';
  document.getElementById('catch-auth-description').textContent='Update the fishing operation details and catch quantities.';
  document.getElementById('edit-catch-date').value=op.date||'';
  document.getElementById('edit-catch-location').value=op.location||'';
  document.getElementById('edit-catch-recorder').value=op.recorder||'';
  document.getElementById('edit-catch-remarks').value=op.remarks||'';
  document.getElementById('catch-edit-lines').innerHTML='';
  op.lines.forEach(line=>addEditCatchLine(line));
 }else{
  document.getElementById('catch-auth-title').textContent='Authorize removal';
  document.getElementById('catch-auth-description').textContent='Enter the GUFA password to continue removing this fishing operation.';
 }
 const focusPassword=()=>{const field=document.getElementById('catch-auth-password');if(action==='remove'&&field){field.focus({preventScroll:true});field.select()}};
 try{
  if(window.bootstrap?.Modal){
   const modal=window.bootstrap.Modal.getOrCreateInstance(modalEl,{backdrop:'static',keyboard:true,focus:true});
   if(action==='remove')modalEl.addEventListener('shown.bs.modal',focusPassword,{once:true});
   modal.show();
   if(action==='remove')setTimeout(focusPassword,350);
  }else{
   let backdrop=document.getElementById('catch-operation-backdrop');
   if(!backdrop){backdrop=document.createElement('div');backdrop.id='catch-operation-backdrop';backdrop.className='modal-backdrop fade';document.body.appendChild(backdrop)}
   backdrop.classList.add('show');modalEl.style.display='block';modalEl.removeAttribute('aria-hidden');modalEl.setAttribute('aria-modal','true');modalEl.setAttribute('role','dialog');modalEl.classList.add('show');document.body.classList.add('modal-open');focusPassword();
  }
 }catch(error){
  console.error('Unable to open Bootstrap catch modal:',error);
  modalEl.style.display='block';modalEl.removeAttribute('aria-hidden');modalEl.setAttribute('aria-modal','true');modalEl.setAttribute('role','dialog');modalEl.classList.add('show');document.body.classList.add('modal-open');focusPassword();
 }
}
function addEditCatchLine(line={fishId:'',kg:''}){const row=document.createElement('div');row.className='catch-fish-row';row.innerHTML='<div class="catch-fish-heading"><select aria-label="Fish type" required><option value="">Select fish type</option>'+options(db.fishTypes,line.fishId)+'</select><button type="button" class="btn btn-outline-light btn-sm catch-add-batch">＋ Add batch</button><button type="button" class="icon-button catch-remove-fish" aria-label="Remove fish type">×</button></div><div class="catch-batches"></div><div class="catch-fish-total">Fish total: <strong>0 kg</strong></div>';const batches=row.querySelector('.catch-batches');(line.batches?.length?line.batches:[line.kg??'']).forEach(value=>addCatchBatch(batches,value));row.querySelector('.catch-add-batch').addEventListener('click',()=>addCatchBatch(batches));row.querySelector('.catch-remove-fish').addEventListener('click',()=>row.remove());document.getElementById('catch-edit-lines').append(row);const total=row.querySelector('.catch-fish-total strong');total.textContent=kg([...batches.querySelectorAll('.catch-batch-kg')].reduce((s,input)=>s+(Number(input.value)||0),0))}
const catchAuthForm=document.getElementById('catch-auth-form');
if(catchAuthForm){
catchAuthForm.addEventListener('submit',e=>{e.preventDefault();if(document.getElementById('catch-auth-password').value!==GUFA_TEMP_PASSWORD){document.getElementById('catch-auth-error').textContent='Incorrect GUFA password. Try again.';return}const op=opById(activeCatchOperationId);if(!op)return;document.getElementById('catch-auth-section').hidden=true;if(activeCatchAction==='remove'){document.getElementById('catch-remove-section').hidden=false;const linked=db.allocations.some(a=>a.operationId===op.id)||db.releases.some(r=>r.operationId===op.id);document.getElementById('catch-remove-warning').textContent=linked?'This operation has sale allocations or fish releases. Remove or reconcile those records first; this operation cannot be deleted.':'This permanently removes the fishing operation. This action cannot be undone.';document.getElementById('catch-confirm-remove').disabled=linked;return}document.getElementById('catch-edit-section').hidden=false;document.getElementById('edit-catch-date').value=op.date||'';document.getElementById('edit-catch-location').value=op.location||'';document.getElementById('edit-catch-recorder').value=op.recorder||'';document.getElementById('edit-catch-remarks').value=op.remarks||'';document.getElementById('catch-edit-lines').innerHTML='';op.lines.forEach(line=>addEditCatchLine(line))});
document.getElementById('add-edit-catch-row').addEventListener('click',()=>addEditCatchLine());
document.getElementById('catch-edit-form').addEventListener('submit',e=>{e.preventDefault();const op=opById(activeCatchOperationId);if(!op)return;const lines=readCatchLines(document.getElementById('catch-edit-lines'));if(!lines.length||lines.some(x=>!x.fishId||!x.batches.length||x.batches.some(value=>!(value>0))))return toast('Add at least one valid batch for every fish type.');if(new Set(lines.map(x=>x.fishId)).size!==lines.length)return toast('Add each fish type only once per fishing operation.');for(const line of lines){const allocation=db.allocations.find(a=>a.operationId===op.id&&a.fishId===line.fishId);const released=db.releases.filter(r=>r.operationId===op.id&&r.fishId===line.fishId).reduce((sum,r)=>sum+r.kg,0);if(allocation&&((allocation.setForSaleKg??allocation.availableKg)>fishShareBreakdown(line).bosero||released>(allocation.setForSaleKg??allocation.availableKg)))return toast('Cannot reduce '+(fishById(line.fishId)?.name||'fish')+' catch: existing sale allocation or releases would exceed the new catch.')}if(db.allocations.some(a=>a.operationId===op.id&&!lines.some(l=>l.fishId===a.fishId)))return toast('Cannot remove a fish type that already has a sale allocation.');op.date=document.getElementById('edit-catch-date').value;op.location=document.getElementById('edit-catch-location').value.trim();op.recorder=document.getElementById('edit-catch-recorder').value.trim();op.remarks=document.getElementById('edit-catch-remarks').value.trim();op.lines=lines.map(({fishId,kg,batches})=>({fishId,kg,batches}));bootstrap.Modal.getOrCreateInstance(document.getElementById('catch-operation-dialog')).hide();save();toast('Fishing operation updated.')});
document.getElementById('catch-confirm-remove').addEventListener('click',()=>{const op=opById(activeCatchOperationId);if(!op)return;if(db.allocations.some(a=>a.operationId===op.id)||db.releases.some(r=>r.operationId===op.id))return toast('This operation has linked transactions and cannot be removed.');db.operations=db.operations.filter(x=>x.id!==op.id);bootstrap.Modal.getOrCreateInstance(document.getElementById('catch-operation-dialog')).hide();save();toast('Fishing operation removed.')});
document.getElementById('catch-dialog-cancel')?.addEventListener('click',()=>bootstrap.Modal.getOrCreateInstance(document.getElementById('catch-operation-dialog')).hide());
['catch-dialog-cancel-alt','catch-dialog-cancel-edit','catch-dialog-cancel-remove'].forEach(id=>document.getElementById(id)?.addEventListener('click',()=>bootstrap.Modal.getOrCreateInstance(document.getElementById('catch-operation-dialog')).hide()));
}
let allocationFilterOperation=new URLSearchParams(location.search).get('operationId')||'all',allocationSortKey='date',allocationSortDirection='desc',allocationModalContext=null;
function allocationRows(){
 const rows=[];
 db.operations.forEach(o=>o.lines.forEach(l=>{
  if(allocationFilterOperation!=='all'&&o.id!==allocationFilterOperation)return;
  const alloc=db.allocations.find(a=>a.operationId===o.id&&a.fishId===l.fishId);
  const sold=alloc?db.releases.filter(x=>x.operationId===o.id&&x.fishId===l.fishId).reduce((sum,x)=>sum+x.kg,0):0;
  rows.push({operation:o,line:l,fish:fishById(l.fishId),allocation:alloc,sold,available:alloc?remaining(o.id,l.fishId):0});
 }));
 const value=row=>({date:row.operation.createdAt||row.operation.date,fish:row.fish?.name||'Unknown',catch:row.line.kg,barangay:fishShareBreakdown(row.line).barangay,maintenance:fishShareBreakdown(row.line).maintenance,bosero:fishShareBreakdown(row.line).bosero,setForSale:row.allocation?(row.allocation.setForSaleKg??row.allocation.availableKg):0,boseroSharing:Math.max(0,fishShareBreakdown(row.line).bosero-(row.allocation?(row.allocation.setForSaleKg??row.allocation.availableKg):0)),released:row.sold,available:row.available})[allocationSortKey];
 rows.sort((a,b)=>{const av=value(a),bv=value(b);const cmp=typeof av==='number'?av-bv:String(av).localeCompare(String(bv),undefined,{numeric:true});return cmp*(allocationSortDirection==='asc'?1:-1)});
 return rows;
}
function renderAllocation(){
 const ops=db.operations,filter=document.getElementById('inventory-operation-filter');
 if(filter){const current=allocationFilterOperation;filter.innerHTML='<option value="all">All fishing operations</option>'+ops.map(o=>'<option value="'+esc(o.id)+'">'+esc(displayDateTime(o)+' · '+o.location)+'</option>').join('');filter.value=ops.some(o=>o.id===current)?current:'all';allocationFilterOperation=filter.value}
 document.getElementById('allocation-operation').innerHTML='<option value="">Choose operation</option>'+ops.map(o=>'<option value="'+o.id+'">'+esc(o.date+' · '+o.location)+'</option>').join('');
 document.getElementById('allocation-fish').innerHTML='<option value="">Choose fish</option>'+options(db.fishTypes);
 const rows=allocationRows(),labels=[['date','Date'],['fish','Fish'],['catch','Total catch'],['barangay','Barangay 20%'],['maintenance','Maintenance 20%'],['bosero','Bosero 60%'],['setForSale','Set for sale'],['boseroSharing','Bosero Sharing'],['released','Released'],['available','Available']];
 const host=document.getElementById('inventory-table');
 host.innerHTML=rows.length?'<div class="allocation-card-list">'+rows.map(row=>'<article class="allocation-card"><div class="allocation-card-heading"><div><span class="allocation-card-label">Fishing operation</span><strong>'+esc(displayDateTime(row.operation))+'</strong></div><span class="allocation-fish-name">'+esc(row.fish?.name||'Unknown')+'</span></div><div class="allocation-card-metrics">'+'<div class="allocation-card-metric allocation-total"><span>Total catch</span><strong>'+kg(row.line.kg)+'</strong></div><div class="allocation-shares-group"><div class="allocation-group-title">Shares</div><div class="allocation-share-grid">'+[['Barangay',kg(fishShareBreakdown(row.line).barangay)],['Maintenance',kg(fishShareBreakdown(row.line).maintenance)],['Bosero',kg(fishShareBreakdown(row.line).bosero)]].map(([label,value])=>'<div class="allocation-card-metric"><span>'+label+'</span><strong>'+value+'</strong></div>').join('')+'</div></div><div class="allocation-card-metric allocation-bosero-sharing"><span>Bosero sharing</span><strong>'+kg(Math.max(0,fishShareBreakdown(row.line).bosero-(row.allocation?(row.allocation.setForSaleKg??row.allocation.availableKg):0)))+'</strong></div><div class="allocation-card-metric allocation-set-for-sale"><span>Set for sale</span><strong>'+kg(row.allocation?(row.allocation.setForSaleKg??row.allocation.availableKg):0)+'</strong></div><div class="allocation-release-availability"><div class="allocation-card-metric"><span>Released</span><strong>'+kg(row.sold)+'</strong></div><div class="allocation-card-metric"><span>Available</span><strong>'+kg(row.available)+'</strong></div></div><div class="allocation-card-editors"><button type="button" class="share-value-button" data-set-for-sale-edit="'+esc(row.operation.id)+'" data-fish-id="'+esc(row.line.fishId)+'">Edit</button></div><div class="allocation-action-group"><a class="inventory-action-btn inventory-action-sale" href="'+treasurerPath+'sales/?operationId='+encodeURIComponent(row.operation.id)+'&fishId='+encodeURIComponent(row.line.fishId)+'&date='+encodeURIComponent(row.operation.date)+'"><span class="inventory-action-icon" aria-hidden="true">↗</span><span>Sell / Utang</span></a><button type="button" class="inventory-action-btn inventory-action-delete" aria-label="Delete '+esc(row.fish?.name||'fish')+' sale availability" data-inventory-delete="'+esc(row.operation.id)+'" data-fish-id="'+esc(row.line.fishId)+'" '+(!row.allocation?'disabled':'')+'><span class="inventory-action-icon" aria-hidden="true">×</span><span>Delete</span></button></div></article>').join('')+'</div>':empty('No fishing operations match this filter.');
 host.querySelectorAll('[data-set-for-sale-edit]').forEach(button=>button.onclick=()=>openSetForSaleModal(button.dataset.setForSaleEdit,button.dataset.fishId));
 host.querySelectorAll('[data-share-edit]').forEach(button=>button.onclick=()=>openShareModal(button.dataset.shareEdit,button.dataset.fishId));
 host.querySelectorAll('[data-inventory-sort]').forEach(button=>button.onclick=()=>{const key=button.dataset.inventorySort;if(allocationSortKey===key)allocationSortDirection=allocationSortDirection==='asc'?'desc':'asc';else{allocationSortKey=key;allocationSortDirection='asc'}renderAllocation()});
 host.querySelectorAll('[data-inventory-edit]').forEach(button=>button.onclick=()=>openAllocationModal('edit',button.dataset.inventoryEdit,button.dataset.fishId));
 host.querySelectorAll('[data-inventory-delete]').forEach(button=>button.onclick=()=>openAllocationModal('delete',button.dataset.inventoryDelete,button.dataset.fishId));
}
function openSetForSaleModal(opId,fishId){
 const operation=opById(opId),line=operation?.lines.find(x=>x.fishId===fishId);if(!line)return;
 const allocation=db.allocations.find(a=>a.operationId===opId&&a.fishId===fishId),share=fishShareBreakdown(line);
 const sold=db.releases.filter(x=>x.operationId===opId&&x.fishId===fishId).reduce((sum,x)=>sum+x.kg,0),modal=document.getElementById('allocation-action-modal');
 const current=allocation?(allocation.setForSaleKg??allocation.availableKg??0):0;
 allocationModalContext={mode:'set-for-sale',opId,fishId,sold,previous:current,hadAllocation:!!allocation,previousBarangay:line.barangayShareKg,previousMaintenance:line.maintenanceShareKg};
 document.getElementById('allocation-modal-title').textContent=allocation?'Edit sale quantity and fish shares':'Set initial sale quantity and fish shares';
 document.getElementById('allocation-modal-body').innerHTML='<p>'+esc(fishById(fishId)?.name||'Fish')+' · '+esc(operation.location)+' · Total catch: '+kg(line.kg)+'</p><label class="form-label" for="share-barangay-kg">Barangay share (max '+kg(share.max)+')</label><input class="form-control mb-3" id="share-barangay-kg" type="number" min="0" max="'+share.max+'" step="0.01" value="'+share.barangay+'"><label class="form-label" for="share-maintenance-kg">Maintenance share (max '+kg(share.max)+')</label><input class="form-control mb-3" id="share-maintenance-kg" type="number" min="0" max="'+share.max+'" step="0.01" value="'+share.maintenance+'"><div class="share-preview mb-3" id="share-bosero-preview">Bosero: '+kg(share.bosero)+'</div><label class="form-label" for="set-for-sale-kg">Set for sale (kg)</label><input class="form-control" id="set-for-sale-kg" type="number" min="'+sold+'" max="'+share.bosero+'" step="0.01" value="'+current+'"><div class="form-text">Already released: '+kg(sold)+'. Combined Barangay and Maintenance shares cannot exceed 40%. Set-for-sale cannot exceed the remaining Bosero share or be lower than fish already released.</div>';
 const updatePreview=()=>{const b=Number(document.getElementById('share-barangay-kg').value)||0,m=Number(document.getElementById('share-maintenance-kg').value)||0,bosero=Math.max(0,line.kg-b-m),sale=document.getElementById('set-for-sale-kg');document.getElementById('share-bosero-preview').textContent='Bosero: '+kg(bosero);sale.max=String(bosero);};
 document.getElementById('share-barangay-kg').oninput=updatePreview;document.getElementById('share-maintenance-kg').oninput=updatePreview;
 const confirm=document.getElementById('allocation-modal-confirm');confirm.textContent='Save distribution and sale quantity';confirm.className='btn btn-primary';bootstrap.Modal.getOrCreateInstance(modal).show();
}
function openShareModal(opId,fishId){
 const operation=opById(opId),line=operation?.lines.find(x=>x.fishId===fishId);if(!line)return;
 const share=fishShareBreakdown(line),modal=document.getElementById('allocation-action-modal');
 allocationModalContext={mode:'shares',opId,fishId,max:share.max};
 document.getElementById('allocation-modal-title').textContent='Edit fish share distribution';
 document.getElementById('allocation-modal-body').innerHTML='<p>'+esc(fishById(fishId)?.name||'Fish')+' · '+esc(operation.location)+' · Total catch: '+kg(line.kg)+'</p><label class="form-label" for="share-barangay-kg">Barangay share (max '+kg(share.max)+')</label><input class="form-control mb-3" id="share-barangay-kg" type="number" min="0" max="'+share.max+'" step="0.01" value="'+share.barangay+'"><label class="form-label" for="share-maintenance-kg">Maintenance share (max '+kg(share.max)+')</label><input class="form-control mb-3" id="share-maintenance-kg" type="number" min="0" max="'+share.max+'" step="0.01" value="'+share.maintenance+'"><p class="form-text">Each share can be reduced to zero. Any deduction is added to Bosero. Combined shares cannot exceed 40%.</p><div class="share-preview" id="share-bosero-preview">Bosero: '+kg(share.bosero)+'</div>';
 const preview=()=>{const b=Number(document.getElementById('share-barangay-kg').value),m=Number(document.getElementById('share-maintenance-kg').value);document.getElementById('share-bosero-preview').textContent='Bosero: '+kg(Math.max(0,line.kg-b-m))};
 document.getElementById('share-barangay-kg').oninput=preview;document.getElementById('share-maintenance-kg').oninput=preview;
 const confirm=document.getElementById('allocation-modal-confirm');confirm.textContent='Save distribution';confirm.className='btn btn-primary';bootstrap.Modal.getOrCreateInstance(modal).show();
}
function openAllocationModal(mode,opId,fishId){
 const modalElement=document.getElementById('allocation-action-modal'),title=document.getElementById('allocation-modal-title'),body=document.getElementById('allocation-modal-body'),saveButton=document.getElementById('allocation-modal-confirm');
 const allocation=db.allocations.find(a=>a.operationId===opId&&a.fishId===fishId);if(!allocation)return;
 const operation=opById(opId),line=operation?.lines.find(x=>x.fishId===fishId);if(!line)return;
 const sold=db.releases.filter(x=>x.operationId===opId&&x.fishId===fishId).reduce((sum,x)=>sum+x.kg,0);
 allocationModalContext={mode,opId,fishId,sold,max:fishShareBreakdown(line).bosero};
 if(mode==='edit'){title.textContent='Edit set-for-sale quantity';body.innerHTML='<p class="mb-3">'+esc(fishById(fishId)?.name||'Fish')+' · '+esc(operation.location)+'</p><label class="form-label" for="allocation-modal-kg">Set for sale (kg)</label><input class="form-control" id="allocation-modal-kg" type="number" min="'+sold+'" max="'+(fishShareBreakdown(line).bosero)+'" step="0.01" value="'+(allocation.setForSaleKg??allocation.availableKg)+'"><div class="form-text">Already released: '+kg(sold)+' · Available will be set-for-sale quantity minus released fish.</div>';saveButton.textContent='Save changes';saveButton.className='btn btn-primary'}
 else{title.textContent='Delete sale availability';body.innerHTML='<p>Delete the sale availability entry for <strong>'+esc(fishById(fishId)?.name||'Fish')+'</strong> from <strong>'+esc(operation.location)+'</strong>?</p><p class="text-secondary mb-0">The fishing catch itself will not be deleted.</p>';saveButton.textContent='Delete entry';saveButton.className='btn btn-danger'}
 if(window.bootstrap?.Modal)bootstrap.Modal.getOrCreateInstance(modalElement).show();else toast('The edit dialog could not load. Please refresh the page.');
}
document.getElementById('allocation-modal-confirm')?.addEventListener('click',()=>{
 const context=allocationModalContext;if(!context)return;
 if(context.mode==='set-for-sale'){const line=opById(context.opId)?.lines.find(x=>x.fishId===context.fishId),next=Number(document.getElementById('set-for-sale-kg')?.value),barangay=Number(document.getElementById('share-barangay-kg')?.value),maintenance=Number(document.getElementById('share-maintenance-kg')?.value),bosero=line?line.kg-barangay-maintenance:0;if(!line||![next,barangay,maintenance].every(Number.isFinite)||barangay<0||maintenance<0||barangay>line.kg*.2||maintenance>line.kg*.2||barangay+maintenance>line.kg*.4)return toast('Each share must be between 0 and 20%, and combined shares cannot exceed 40%.');if(next<context.sold||next>bosero)return toast('Set-for-sale must be between '+kg(context.sold)+' and '+kg(bosero)+'.');const existing=db.allocations.find(a=>a.operationId===context.opId&&a.fishId===context.fishId),previousAllocation=existing?{...existing}:null,previousBarangay=line.barangayShareKg,previousMaintenance=line.maintenanceShareKg;line.barangayShareKg=barangay;line.maintenanceShareKg=maintenance;if(existing)existing.setForSaleKg=next;else db.allocations.push({id:uid(),operationId:context.opId,fishId:context.fishId,setForSaleKg:next,availableKg:next});save().then(saved=>{if(!saved){const idx=db.allocations.findIndex(a=>a.operationId===context.opId&&a.fishId===context.fishId);if(previousAllocation)db.allocations[idx]=previousAllocation;else if(idx>=0)db.allocations.splice(idx,1);if(previousBarangay===undefined)delete line.barangayShareKg;else line.barangayShareKg=previousBarangay;if(previousMaintenance===undefined)delete line.maintenanceShareKg;else line.maintenanceShareKg=previousMaintenance;renderAllocation();return;}renderAllocation();toast('Fish shares and set-for-sale quantity updated.')})}else if(context.mode==='shares'){const line=opById(context.opId)?.lines.find(x=>x.fishId===context.fishId),barangay=Number(document.getElementById('share-barangay-kg')?.value),maintenance=Number(document.getElementById('share-maintenance-kg')?.value);if(!line||!Number.isFinite(barangay)||!Number.isFinite(maintenance)||barangay<0||maintenance<0||barangay>context.max||maintenance>context.max||barangay+maintenance>line.kg*.4)return toast('Each share must be between 0 and 20%, and combined shares cannot exceed 40%.');const allocation=db.allocations.find(a=>a.operationId===context.opId&&a.fishId===context.fishId),released=db.releases.filter(x=>x.operationId===context.opId&&x.fishId===context.fishId).reduce((sum,x)=>sum+x.kg,0),bosero=line.kg-barangay-maintenance;if((allocation&&(allocation.setForSaleKg??allocation.availableKg)>bosero)||released>bosero)return toast('New Bosero share is below the amount already allocated or released. Adjust sale availability first.');const previousBarangay=line.barangayShareKg,previousMaintenance=line.maintenanceShareKg;line.barangayShareKg=barangay;line.maintenanceShareKg=maintenance;save().then(saved=>{if(!saved){if(previousBarangay===undefined)delete line.barangayShareKg;else line.barangayShareKg=previousBarangay;if(previousMaintenance===undefined)delete line.maintenanceShareKg;else line.maintenanceShareKg=previousMaintenance;renderAllocation();return;}toast('Fish share distribution updated.')})}else if(context.mode==='edit'){const input=document.getElementById('allocation-modal-kg'),next=Number(input?.value),allocation=db.allocations.find(a=>a.operationId===context.opId&&a.fishId===context.fishId);if(!Number.isFinite(next)||next<context.sold||next>context.max)return toast('Enter a quantity between '+kg(context.sold)+' and '+kg(context.max)+'.');if(allocation)allocation.setForSaleKg=next;save();toast('Set-for-sale quantity updated.') }
 else{const released=db.releases.some(x=>x.operationId===context.opId&&x.fishId===context.fishId);if(released)return toast('This allocation cannot be deleted because fish have already been released.');db.allocations=db.allocations.filter(a=>!(a.operationId===context.opId&&a.fishId===context.fishId));save();toast('Sale availability deleted.')}
 allocationModalContext=null;bootstrap.Modal.getOrCreateInstance(document.getElementById('allocation-action-modal')).hide();
});
document.getElementById('inventory-operation-filter')?.addEventListener('change',event=>{allocationFilterOperation=event.target.value;const params=new URLSearchParams(location.search);if(allocationFilterOperation==='all')params.delete('operationId');else params.set('operationId',allocationFilterOperation);const query=params.toString();history.replaceState({page:'inventory'},'',location.pathname+(query?'?'+query:'')+location.hash);renderAllocation()});
document.getElementById('allocation-operation').onchange=()=>{const op=opById(document.getElementById('allocation-operation').value);const ids=op?.lines.map(x=>x.fishId)||[];document.getElementById('allocation-fish').innerHTML='<option value="">Choose fish</option>'+options(ids.map(id=>({id,name:fishById(id)?.name||'Unknown'})))};
document.getElementById('allocation-form').onsubmit=e=>{e.preventDefault();const opId=document.getElementById('allocation-operation').value,fishId=document.getElementById('allocation-fish').value,availableKg=Number(document.getElementById('allocation-kg').value),op=opById(opId),line=op?.lines.find(x=>x.fishId===fishId);if(!line||availableKg<0||availableKg>fishShareBreakdown(line).bosero)return toast('Available-for-sale quantity cannot exceed the Bosero 60% allocation.');const existing=db.allocations.find(x=>x.operationId===opId&&x.fishId===fishId);if(existing){if(db.releases.some(x=>x.operationId===opId&&x.fishId===fishId)&&availableKg<db.releases.filter(x=>x.operationId===opId&&x.fishId===fishId).reduce((s,x)=>s+x.kg,0))return toast('Quantity cannot be lower than fish already released.');existing.setForSaleKg=availableKg}else db.allocations.push({id:uid(),operationId:opId,fishId,setForSaleKg:availableKg,availableKg});save();e.target.reset();document.getElementById('allocation-fish').innerHTML='<option value="">Choose fish</option>'+options(db.fishTypes);toast('Sale availability saved.')};
function setMode(mode){
 const utang=mode==='utang';
 document.getElementById('release-mode').value=mode;
 document.querySelectorAll('[data-mode]').forEach(b=>b.classList.toggle('active',b.dataset.mode===mode));
 document.getElementById('buyer-field').hidden=utang;
 document.getElementById('bosero-field').hidden=!utang;
 document.getElementById('payment-field').hidden=utang;
 document.getElementById('release-paid').required=!utang;
 const payableField=document.getElementById('payable-field'),changeField=document.getElementById('change-field');
 if(payableField)payableField.hidden=false;if(changeField)changeField.hidden=utang;
 document.getElementById('release-operation-filter').closest('label').hidden=false;
 document.getElementById('release-date').closest('label').hidden=false;
 document.getElementById('release-operation-filter').required=true;
 document.getElementById('release-date').required=true;
 document.querySelectorAll('#release-items input,#release-items select').forEach(field=>field.required=true);
 document.getElementById('release-items').hidden=false;
 document.getElementById('add-release-fish').hidden=false;
 document.getElementById('utang-payment-items').hidden=true;
 const text=(id,value)=>{const el=document.getElementById(id);if(el)el.textContent=value};
 text('release-items-title','Fish items');text('release-items-description','Add each fish type included in this transaction.');
 text('release-party-title',utang?'Bosero credit':'Buyer & payment');
 text('release-party-description',utang?'Record fish taken by this Bosero on credit. No payment is collected in this transaction.':'One buyer and one payment for all fish items.');
 text('release-payable-label',utang?'Total utang (₱)':'Total payable (₱)');
 const boseroField=document.getElementById('release-bosero');if(boseroField)boseroField.required=utang;
 updateReleaseTotal();
}

let selectedReleasePaymentIds=new Set();
function renderUtangPaymentRecords(){
 const memberId=document.getElementById('release-bosero')?.value||'',rows=memberId?boseroUtangRows(memberId):[],host=document.getElementById('utang-record-list');if(!host)return;
 selectedReleasePaymentIds=new Set([...selectedReleasePaymentIds].filter(id=>rows.some(row=>row.id===id)));
 host.innerHTML=rows.length?rows.map(row=>'<label class="utang-payment-record"><input type="checkbox" data-utang-release="'+esc(row.id)+'" '+(selectedReleasePaymentIds.has(row.id)?'checked':'')+'><span class="utang-payment-record-main"><strong>'+esc(fishById(row.fishId)?.name||'Fish')+' · '+kg(row.kg)+'</strong><small>'+esc(opById(row.operationId)?.location||'Fishing operation')+' · '+esc(displayDateTime(row))+' · '+money(row.price)+'/kg</small></span><strong class="utang-payment-record-balance">'+money(row.balance)+'</strong></label>').join(''):'<div class="empty-state">'+(memberId?'No unpaid utang records for this Bosero.':'Choose a Bosero to load unpaid utang records.')+'</div>';
 syncUtangPaymentSummary();
}
function syncUtangPaymentSummary(){
 const memberId=document.getElementById('release-bosero')?.value||'',rows=memberId?boseroUtangRows(memberId):[],selected=rows.filter(row=>selectedReleasePaymentIds.has(row.id)),total=selected.reduce((sum,row)=>sum+row.balance,0),given=Number(document.getElementById('release-paid').value)||0;
 const count=document.getElementById('utang-record-count');if(count)count.textContent=selected.length+' selected';
 const payable=document.getElementById('release-payable');if(payable)payable.textContent=money(total);
 const change=document.getElementById('release-change');if(change)change.textContent=money(Math.max(0,given-total));
 const totalLabel=document.getElementById('release-total');if(totalLabel)totalLabel.textContent='Total payable: '+money(total);
}
document.getElementById('release-bosero')?.addEventListener('change',()=>{selectedReleasePaymentIds.clear();renderUtangPaymentRecords()});
document.getElementById('utang-record-list')?.addEventListener('change',event=>{const checkbox=event.target.closest('[data-utang-release]');if(!checkbox)return;if(checkbox.checked)selectedReleasePaymentIds.add(checkbox.dataset.utangRelease);else selectedReleasePaymentIds.delete(checkbox.dataset.utangRelease);syncUtangPaymentSummary()});
document.getElementById('release-paid')?.addEventListener('input',()=>{if(document.getElementById('release-mode').value==='utang')syncUtangPaymentSummary()});
document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>setMode(b.dataset.mode));
function applyReleasePrefill(){
 const params=new URLSearchParams(location.search),operationId=params.get('operationId'),fishId=params.get('fishId'),date=params.get('date');
 if(pageFromPath()!=='sales')return;
 const operationSelect=document.getElementById('release-operation-filter');
 if(operationId&&operationSelect&&db.operations.some(operation=>operation.id===operationId))operationSelect.value=operationId;
 if(date){const dateInput=document.getElementById('release-date');if(dateInput)dateInput.value=date;}
 releaseFishOptions();
 const fishSelect=document.getElementById('release-fish');
 if(fishId&&fishSelect&&[...fishSelect.options].some(option=>option.value===fishId)){
  fishSelect.value=fishId;
  const fish=fishById(fishId),priceInput=document.getElementById('release-price');
  if(priceInput)priceInput.value=fish?.price||'';
  updateReleaseAvailability();updateReleaseTotal();
 }
 const mode=params.get('mode');if(mode==='sale'||mode==='utang')setMode(mode);
 document.getElementById('release-form')?.scrollIntoView({behavior:'smooth',block:'start'});
}
function releaseOperationOptions(){
 const select=document.getElementById('release-operation-filter');if(!select)return;
 const selected=select.value;
 select.innerHTML='<option value="">Choose fishing operation</option>'+db.operations.map(o=>'<option value="'+esc(o.id)+'">'+esc(displayDateTime(o)+' · '+o.location)+'</option>').join('');
 select.value=db.operations.some(o=>o.id===selected)?selected:'';
}
function releaseFishOptions(){
 document.querySelectorAll('.release-fish').forEach(select=>{const selected=select.value;populateReleaseFishSelect(select);if([...select.options].some(option=>option.value===selected))select.value=selected;});
 updateReleaseAvailability();
}
function updateReleaseAvailability(){
 const operationId=document.getElementById('release-operation-filter')?.value||'';
 document.querySelectorAll('.release-item-row').forEach(row=>{
  const fishSelect=row.querySelector('.release-fish'),qty=row.querySelector('.release-kg');
  const fishId=fishSelect?.value||'',item=opById(operationId)?.lines.find(line=>line.fishId===fishId),available=item?remaining(operationId,fishId):0;
  if(qty){qty.max=available>0?String(available):'';if(Number(qty.value)>available)qty.value='';}
  let note=row.querySelector('.release-item-available');if(!note){note=document.createElement('small');note.className='help-text release-item-available';row.appendChild(note);}
  note.textContent=fishId?'Available: '+kg(available):'Choose fish for this operation.';
 });
}
function releaseItemRows(){return [...document.querySelectorAll('.release-item-row')]}
function updateReleaseTotal(){
 const total=releaseItemRows().reduce((sum,row)=>sum+(Number(row.querySelector('.release-kg')?.value)||0)*(Number(row.querySelector('.release-price')?.value)||0),0);
 const itemCount=releaseItemRows().length,countLabel=document.getElementById('release-item-count');if(countLabel)countLabel.textContent=itemCount+' '+(itemCount===1?'item':'items');
 const mode=document.getElementById('release-mode').value,received=Number(document.getElementById('release-paid').value)||0,change=Math.max(0,received-total);
 document.getElementById('release-total').textContent=(mode==='sale'?'Total payable: ':'Total utang: ')+money(total);
 const payable=document.getElementById('release-payable'),changeLabel=document.getElementById('release-change');
 if(payable)payable.textContent=money(total);if(changeLabel)changeLabel.textContent=money(change);
}
const addFishModalEl=document.getElementById('add-fish-item-modal');
const addFishModal=addFishModalEl&&window.bootstrap?new bootstrap.Modal(addFishModalEl):null;
document.getElementById('add-release-fish')?.addEventListener('click',()=>{
 const operationId=document.getElementById('release-operation-filter').value;if(!operationId)return toast('Choose a fishing operation first.');
 const select=document.getElementById('new-release-fish');populateReleaseFishSelect(select);
 document.getElementById('new-release-kg').value='';
 document.getElementById('new-release-price').value='';
 const available=document.getElementById('new-release-available');if(available)available.textContent='Select a fish to see its available quantity.';
 if(addFishModal)addFishModal.show();else toast('Unable to open the add-fish dialog.');
});
document.getElementById('new-release-fish')?.addEventListener('change',()=>{
 const id=document.getElementById('new-release-fish').value,fish=fishById(id),price=document.getElementById('new-release-price');
 if(price)price.value=fish?.price||'';
 const operationId=document.getElementById('release-operation-filter').value,available=remaining(operationId,id),note=document.getElementById('new-release-available');
 if(note)note.textContent=id?'Available for this operation: '+kg(available):'Select a fish to see its available quantity.';
});
document.getElementById('confirm-add-release-fish')?.addEventListener('click',()=>{
 const fishId=document.getElementById('new-release-fish').value,qty=Number(document.getElementById('new-release-kg').value),price=Number(document.getElementById('new-release-price').value),operationId=document.getElementById('release-operation-filter').value;
 if(!fishId||!(qty>0)||!(price>0))return toast('Complete fish, quantity, and price.');
 if(releaseItemRows().some(row=>row.querySelector('.release-fish')?.value===fishId))return toast('This fish is already in the transaction.');
 if(qty>remaining(operationId,fishId))return toast('Quantity exceeds the available amount for this fish.');
 const container=document.getElementById('release-items'),row=document.createElement('div');row.className='release-item-row';
 row.innerHTML='<label><span class="release-item-caption">Fish type</span><select class="release-fish" required></select></label><label>Quantity (kg)<input class="release-kg" type="number" min="0.01" step="0.01" required></label><label>Price per kg (₱)<input class="release-price" type="number" min="0.01" step="0.01" required></label><button type="button" class="btn btn-danger remove-release-fish">Remove</button>';
 container.appendChild(row);populateReleaseFishSelect(row.querySelector('.release-fish'));row.querySelector('.release-fish').value=fishId;row.querySelector('.release-kg').value=qty;row.querySelector('.release-price').value=price;
 updateReleaseAvailability();updateReleaseTotal();if(addFishModal)addFishModal.hide();
});
function populateReleaseFishSelect(select){
 const operationId=document.getElementById('release-operation-filter')?.value||'',operation=opById(operationId);
 const eligible=operation?operation.lines.map(line=>({id:line.fishId,available:remaining(operationId,line.fishId)})).filter(item=>item.available>0):[];
 select.innerHTML='<option value="">Choose available fish</option>'+eligible.map(item=>'<option value="'+esc(item.id)+'">'+esc(fishById(item.id)?.name||'Unknown')+' — '+esc(kg(item.available))+' available</option>').join('');
}
document.getElementById('release-items')?.addEventListener('change',event=>{
 const row=event.target.closest('.release-item-row');if(!row)return;
 if(event.target.matches('.release-fish')){const fish=fishById(event.target.value),price=row.querySelector('.release-price');if(price)price.value=fish?.price||'';}
 updateReleaseAvailability();updateReleaseTotal();
});
document.getElementById('release-items')?.addEventListener('input',updateReleaseTotal);
document.getElementById('release-items')?.addEventListener('click',event=>{
 if(event.target.closest('.remove-release-fish')){event.target.closest('.release-item-row').remove();updateReleaseAvailability();updateReleaseTotal();}
});

releaseOperationOptions();releaseFishOptions();
document.getElementById('release-operation-filter')?.addEventListener('change',()=>{const fish=document.getElementById('release-fish'),price=document.getElementById('release-price'),qty=document.getElementById('release-kg');if(fish)fish.value='';if(price)price.value='';if(qty)qty.value='';releaseFishOptions();updateReleaseTotal()});
document.getElementById('release-date')?.addEventListener('change',()=>{});
// Keep the multi-item updateReleaseTotal implementation above as the single source of truth.
['release-kg','release-price','release-paid'].forEach(id=>{const field=document.getElementById(id);if(field)field.oninput=updateReleaseTotal});
const releaseFishSelect=document.getElementById('release-fish');if(releaseFishSelect)releaseFishSelect.onchange=()=>{const f=fishById(releaseFishSelect.value),price=document.getElementById('release-price');if(price)price.value=f?.price||'';updateReleaseAvailability();updateReleaseTotal()};

let editingPendingId=null;
function pendingDraftFromForm(){
 const items=releaseItemRows().map(row=>({fishId:row.querySelector('.release-fish')?.value||'',kg:Number(row.querySelector('.release-kg')?.value)||0,price:Number(row.querySelector('.release-price')?.value)||0}));
 const bosero=memberById(document.getElementById('release-bosero').value);return {id:editingPendingId||uid(),mode:document.getElementById('release-mode').value,operationId:document.getElementById('release-operation-filter').value,date:document.getElementById('release-date').value,items,buyer:document.getElementById('release-buyer').value,boseroId:bosero?.id||'',boseroDetails:bosero?{id:bosero.id,name:memberName(bosero),nickname:memberNickname(bosero),address:bosero.address||'',position:bosero.position||'',status:bosero.status||'',photo:bosero.photo||''}:null,cashReceived:document.getElementById('release-paid').value,remarks:document.getElementById('release-remarks').value,updatedAt:new Date().toISOString()};
}
function renderPendingTransactions(){
 const drafts=db.pendingReleases||[],count=document.getElementById('pending-transaction-count'),list=document.getElementById('pending-transactions-list');
 if(count)count.textContent=String(drafts.length);
 if(!list)return;
 list.innerHTML=drafts.length?'<div class="pending-draft-list">'+drafts.map(d=>{const total=(d.items||[]).reduce((s,x)=>s+(Number(x.kg)||0)*(Number(x.price)||0),0),fish=(d.items||[]).filter(x=>x.fishId).map(x=>fishById(x.fishId)?.name||'Fish').join(', ')||'No fish selected',op=opById(d.operationId);const member=masterlistMembers.find(m=>String(m.id)===String(d.boseroId))||null,snapshot=d.boseroDetails||null,bosero=d.mode==='utang'?(member?{...snapshot,...member}:snapshot):null,boseroName=bosero?(memberNickname(bosero)||bosero.nickname||memberName(bosero)||bosero.name||'Bosero'):'',fullName=bosero?(memberName(bosero)||bosero.name||''):'',boseroMeta=bosero?[bosero.id,bosero.address,bosero.position,bosero.status].filter(Boolean).join(' · '):'';return '<article class="pending-draft-card"><div class="pending-draft-main"><strong>'+(d.mode==='utang'?'Bosero utang':'Cash sale')+'</strong><span>'+esc(op?.location||'Fishing operation not selected')+' · '+esc(displayDate(d.date))+'</span><small>'+esc(fish)+'</small>'+(d.mode==='utang'?'<button type="button" class="pending-bosero-toggle" aria-expanded="false" data-toggle-bosero="'+esc(d.id)+'">'+(bosero?'View Bosero details':'Bosero details unavailable')+' <span aria-hidden="true">⌄</span></button><div class="pending-bosero-details" data-bosero-details="'+esc(d.id)+'" hidden>'+(bosero?'<span class="pending-bosero-avatar">'+esc((boseroName||'?').slice(0,1).toUpperCase())+'</span><span class="pending-bosero-copy"><strong>'+esc(boseroName)+'</strong>'+(fullName&&fullName!==boseroName?'<small>'+esc(fullName)+'</small>':'')+'<small>'+esc(boseroMeta||'Member details not available')+'</small></span>':'<span class="pending-bosero-copy"><strong>Member details not saved</strong><small>This older pending transaction has no Bosero snapshot. Select the Bosero again after continuing the transaction.</small></span>')+'</div>':'')+'</div><div class="pending-draft-total">'+money(total)+'</div><div class="pending-draft-actions"><button type="button" class="btn btn-sm btn-primary" data-resume-pending="'+esc(d.id)+'">Continue</button><button type="button" class="btn btn-sm btn-outline-danger" data-delete-pending="'+esc(d.id)+'">Remove</button></div></article>'}).join('')+'</div>':'<div class="empty-state">No pending transactions. Save a transaction as pending to continue it later.</div>';
}
document.getElementById('save-pending-transaction')?.addEventListener('click',async()=>{
 const draft=pendingDraftFromForm();if(!draft.operationId)return toast('Choose a fishing operation before saving a pending transaction.');
 if(!draft.items.some(x=>x.fishId||x.kg||x.price))return toast('Add at least one fish item before saving.');
 db.pendingReleases=db.pendingReleases||[];const index=db.pendingReleases.findIndex(x=>x.id===draft.id);
 if(index>=0)db.pendingReleases[index]=draft;else db.pendingReleases.unshift(draft);
 if(await save()){editingPendingId=null;renderPendingTransactions();toast('Transaction saved as pending. You can continue it later.');}
});
document.getElementById('view-pending-transactions')?.addEventListener('click',()=>{renderPendingTransactions();document.getElementById('pending-transactions-dialog').showModal()});
document.getElementById('close-pending-transactions')?.addEventListener('click',()=>document.getElementById('pending-transactions-dialog').close());
document.getElementById('pending-transactions-list')?.addEventListener('click',async event=>{
 const toggle=event.target.closest('[data-toggle-bosero]');if(toggle){const id=toggle.dataset.toggleBosero,details=document.querySelector('[data-bosero-details="'+CSS.escape(id)+'"]'),opening=details?.hidden===true;if(details)details.hidden=!opening;toggle.setAttribute('aria-expanded',String(opening));const arrow=toggle.querySelector('span');if(arrow)arrow.textContent=opening?'⌃':'⌄';return;}
 const resume=event.target.closest('[data-resume-pending]'),remove=event.target.closest('[data-delete-pending]');
 if(remove){const id=remove.dataset.deletePending;db.pendingReleases=(db.pendingReleases||[]).filter(x=>x.id!==id);if(await save()){renderPendingTransactions();toast('Pending transaction removed.');}return;}
 if(resume){const draft=(db.pendingReleases||[]).find(x=>x.id===resume.dataset.resumePending);if(!draft)return;editingPendingId=draft.id;document.getElementById('release-mode').value=draft.mode||'sale';setMode(draft.mode||'sale');document.getElementById('release-operation-filter').value=draft.operationId||'';releaseFishOptions();document.getElementById('release-date').value=draft.date||today();document.getElementById('release-buyer').value=draft.buyer||'';document.getElementById('release-bosero').value=draft.boseroId||'';document.getElementById('release-paid').value=draft.cashReceived||'0';document.getElementById('release-remarks').value=draft.remarks||'';const container=document.getElementById('release-items');container.innerHTML='';(draft.items||[]).forEach((item,index)=>{const row=document.createElement('div');row.className='release-item-row';row.innerHTML='<label><span class="release-item-caption">Fish type</span><select class="release-fish" required></select></label><label>Quantity (kg)<input class="release-kg" type="number" min="0.01" step="0.01" required></label><label>Price per kg (₱)<input class="release-price" type="number" min="0.01" step="0.01" required></label>'+(index?'<button type="button" class="btn btn-danger remove-release-fish">Remove</button>':'');container.appendChild(row);populateReleaseFishSelect(row.querySelector('.release-fish'));row.querySelector('.release-fish').value=item.fishId||'';row.querySelector('.release-kg').value=item.kg||'';row.querySelector('.release-price').value=item.price||'';});if(!draft.items?.length){const row=document.createElement('div');row.className='release-item-row';row.innerHTML='<label><span class="release-item-caption">Fish type</span><select class="release-fish" required></select></label><label>Quantity (kg)<input class="release-kg" type="number" min="0.01" step="0.01" required></label><label>Price per kg (₱)<input class="release-price" type="number" min="0.01" step="0.01" required></label>';container.appendChild(row);populateReleaseFishSelect(row.querySelector('.release-fish'));}updateReleaseAvailability();updateReleaseTotal();document.getElementById('pending-transactions-dialog').close();document.getElementById('release-form').scrollIntoView({behavior:'smooth',block:'start'});toast('Pending transaction loaded. Continue editing and save when ready.');}
});
const releaseForm=document.getElementById('release-form');if(releaseForm)releaseForm.onsubmit=async e=>{
 e.preventDefault();const mode=document.getElementById('release-mode').value;
 const opId=document.getElementById('release-operation-filter').value;
 if(!opId)return toast('Choose a fishing operation.');
 const items=releaseItemRows().map(row=>({fishId:row.querySelector('.release-fish').value,kg:Number(row.querySelector('.release-kg').value),price:Number(row.querySelector('.release-price').value)}));
 if(!items.length||items.some(item=>!item.fishId||!(item.kg>0)||!(item.price>0)))return toast('Complete the fish, quantity, and price for every item.');
 const seen=new Set();for(const item of items){if(seen.has(item.fishId))return toast('A fish type can only appear once per transaction.');seen.add(item.fishId);if(!db.allocations.some(a=>a.operationId===opId&&a.fishId===item.fishId)||remaining(opId,item.fishId)<item.kg)return toast('Not enough available quantity for '+(fishById(item.fishId)?.name||'this fish')+'.');}
 const total=items.reduce((sum,item)=>sum+item.kg*item.price,0),selectedBosero=mode==='utang'?memberById(document.getElementById('release-bosero').value):null;
 if(mode==='utang'&&!selectedBosero)return toast('Choose a Bosero from the GUFA Masterlist.');
 const cashReceived=mode==='sale'?Number(document.getElementById('release-paid').value||0):0,change=mode==='sale'?Math.max(0,cashReceived-total):0;
 if(mode==='sale'&&cashReceived+0.009<total)return toast('Cash received must be at least the total payable.');
 const transactionId=uid(),buyer=document.getElementById('release-buyer').value.trim(),remarks=document.getElementById('release-remarks').value,date=document.getElementById('release-date').value;
 const records=items.map(item=>({id:uid(),transactionId,mode,date,operationId:opId,fishId:item.fishId,kg:item.kg,price:item.price,total:item.kg*item.price,paid:mode==='sale'?item.kg*item.price:0,cashReceived:mode==='sale'?cashReceived:0,change:mode==='sale'?change:0,buyer,bosero:selectedBosero?memberName(selectedBosero):'',boseroId:selectedBosero?.id||'',remarks,createdAt:new Date().toISOString()}));
 db.releases.unshift(...records);if(editingPendingId)db.pendingReleases=(db.pendingReleases||[]).filter(x=>x.id!==editingPendingId);editingPendingId=null;const keepOperationId=opId;save();releaseForm.reset();document.getElementById('release-date').value=today();document.getElementById('release-operation-filter').value=keepOperationId;
 const itemsContainer=document.getElementById('release-items');itemsContainer.innerHTML='<div class="release-item-row"><label>Fish type<select id="release-fish" class="release-fish" required></select></label><label>Quantity (kg)<input type="number" id="release-kg" class="release-kg" min="0.01" step="0.01" required></label><label>Price per kg (₱)<input type="number" id="release-price" class="release-price" min="0.01" step="0.01" required></label></div>';
 populateReleaseFishSelect(document.getElementById('release-fish'));updateReleaseAvailability();setMode(mode);toast(mode==='sale'?(items.length>1?'Multi-fish transaction recorded.':'Fish sale recorded.'):(items.length>1?'Bosero utang items recorded.':'Bosero utang recorded.'));
};
let releaseHistoryFilter='all',releaseHistorySort='date',releaseHistoryDirection='desc';
function renderReleases(){
 const host=document.getElementById('release-history');if(!host)return;
 const filter=document.getElementById('release-history-operation-filter');
 if(filter){const selected=releaseHistoryFilter;filter.innerHTML='<option value="all">All fishing operations</option>'+db.operations.map(o=>'<option value="'+esc(o.id)+'">'+esc(displayDate(o.date)+' · '+o.location)+'</option>').join('');filter.value=db.operations.some(o=>o.id===selected)?selected:'all';releaseHistoryFilter=filter.value;}
 const rows=db.releases.filter(x=>releaseHistoryFilter==='all'||x.operationId===releaseHistoryFilter).slice();
 const value=x=>{const op=opById(x.operationId),fish=fishById(x.fishId);return ({date:x.createdAt||x.date,type:x.mode==='sale'?'Cash sale':'Bosero utang',operation:op?(displayDate(op.date)+' · '+op.location):'Unknown operation',fish:fish?.name||'Unknown',quantity:Number(x.kg)||0,price:Number(x.price)||0,buyer:x.mode==='sale'?x.buyer||'':x.bosero||'',total:Number(x.total)||0,cash:Number(x.mode==='sale'?x.paid:0)||0})[releaseHistorySort];};
 rows.sort((a,b)=>{const av=value(a),bv=value(b),cmp=typeof av==='number'?av-bv:String(av).localeCompare(String(bv),undefined,{numeric:true});return cmp*(releaseHistoryDirection==='asc'?1:-1)});
 const columns=[['date','Date',false],['type','Type',false],['operation','Fishing operation',false],['fish','Fish',false],['quantity','Quantity',true],['price','Price/kg',true],['buyer','Buyer / Bosero',false],['total','Total',true],['cash','Cash received',true]];
 const body=rows.map(x=>{const op=opById(x.operationId);return '<tr><td>'+esc(displayDateTime(x))+'</td><td><span class="badge-soft">'+(x.mode==='sale'?'Cash sale':'Bosero utang')+'</span></td><td>'+esc(op?(displayDate(op.date)+' · '+op.location):'Unknown operation')+'</td><td>'+esc(fishById(x.fishId)?.name||'Unknown')+'</td><td class="number">'+kg(x.kg)+'</td><td class="number">'+money(x.price)+'</td><td>'+esc(x.mode==='sale'?x.buyer:x.bosero)+'</td><td class="number">'+money(x.total)+'</td><td class="number">'+money(x.mode==='sale'?x.paid:0)+'</td></tr>'}).join('');
 const tableHtml='<table class="data-table release-history-table"><thead><tr>'+columns.map(([key,label,numeric])=>'<th class="'+(numeric?'number ':'')+'"><button type="button" class="release-sort-button" data-release-sort="'+key+'" aria-label="Sort by '+label+'">'+label+' <span>'+(releaseHistorySort===key?(releaseHistoryDirection==='asc'?'↑':'↓'):'↕')+'</span></button></th>').join('')+'</tr></thead><tbody>'+body+'</tbody></table>';
 host.innerHTML=rows.length?tableHtml:empty(releaseHistoryFilter==='all'?'No fish sales or Bosero credit records yet.':'No releases for this fishing operation.');
 host.querySelectorAll('[data-release-sort]').forEach(button=>button.addEventListener('click',()=>{const key=button.dataset.releaseSort;if(releaseHistorySort===key)releaseHistoryDirection=releaseHistoryDirection==='asc'?'desc':'asc';else{releaseHistorySort=key;releaseHistoryDirection=key==='date'?'desc':'asc'}renderReleases()}));
}
document.getElementById('release-history-operation-filter')?.addEventListener('change',event=>{releaseHistoryFilter=event.target.value;renderReleases()});
function enhanceBoseroSearch(selectId,placeholder){
  const select=document.getElementById(selectId);
  if(!select)return;
  let wrap=select.parentElement.classList.contains('bosero-search')?select.parentElement:select.parentElement.querySelector('.bosero-search');
  if(!wrap){
    wrap=document.createElement('div');wrap.className='bosero-search';
    select.parentElement.insertBefore(wrap,select);wrap.append(select);
    select.classList.add('bosero-native-select');
    const input=document.createElement('input');input.type='search';input.className='bosero-search-input';input.placeholder=placeholder;input.autocomplete='off';input.setAttribute('aria-label',placeholder);
    const list=document.createElement('div');list.className='bosero-search-results';list.hidden=true;
    wrap.append(input,list);
    const close=()=>{list.hidden=true};
    const choose=(m)=>{select.value=m.id;select.dispatchEvent(new Event('change',{bubbles:true}));input.value=memberSearchLabel(m)+' · '+m.id;close()};
    const populate=(query='')=>{
      const q=query.trim().toLocaleLowerCase();
      const matches=masterlistMembers.filter(m=>(memberName(m)+' '+memberNickname(m)+' '+m.id+' '+m.status).toLocaleLowerCase().includes(q)).slice(0,50);
      list.innerHTML=matches.length?matches.map(m=>'<button type="button" class="bosero-search-option" data-member-id="'+esc(m.id)+'"><strong>'+esc(memberName(m))+'</strong><small>'+esc(m.id)+' · '+esc(m.status)+'</small></button>').join(''):'<div class="bosero-search-empty">No matching Bosero found.</div>';
      list.hidden=false;
    };
    input.addEventListener('focus',()=>populate(input.value));
    input.addEventListener('input',()=>{select.value='';populate(input.value)});
    list.addEventListener('click',e=>{const option=e.target.closest('[data-member-id]');if(!option)return;const m=memberById(option.dataset.memberId);if(m)choose(m)});
    input.addEventListener('keydown',e=>{if(e.key==='Escape')close();if(e.key==='Enter'){e.preventDefault();const first=list.querySelector('[data-member-id]');if(first){const m=memberById(first.dataset.memberId);if(m)choose(m)}}});
    document.addEventListener('click',e=>{if(!wrap.contains(e.target))close()});
  }
  const input=wrap.querySelector('.bosero-search-input');
  const selected=memberById(select.value);
  if(selected)input.value=memberName(selected)+' · '+selected.id;
  else if(!input.matches(':focus'))input.value='';
}
function renderBosero(){const ids=[...new Set([...db.releases.filter(x=>x.mode==='utang').map(boseroIdOf),...db.payments.map(boseroIdOf)])].sort((a,b)=>boseroLabel(a).localeCompare(boseroLabel(b)));document.getElementById('payment-bosero').innerHTML='<option value="">Choose Bosero</option>'+masterlistMembers.map(m=>'<option value="'+esc(m.id)+'">'+esc(memberName(m)+' · '+m.id+' · '+m.status)+'</option>').join('');document.getElementById('release-bosero').innerHTML='<option value="">Choose from Masterlist</option>'+masterlistMembers.map(m=>'<option value="'+esc(m.id)+'">'+esc(memberName(m)+' · '+m.id+' · '+m.status)+'</option>').join('');enhanceBoseroSearch('payment-bosero','Search Bosero by name or ID…');enhanceBoseroSearch('release-bosero','Search Bosero by name or ID…');const rows=ids.map(id=>'<tr><td>'+esc(boseroLabel(id))+'</td><td class="number">'+money(db.releases.filter(x=>x.mode==='utang'&&boseroIdOf(x)===id).reduce((s,x)=>s+x.total,0))+'</td><td class="number">'+money(db.payments.filter(x=>boseroIdOf(x)===id).reduce((s,x)=>s+x.amount,0))+'</td><td class="number negative">'+money(outstanding(id))+'</td></tr>').join('');document.getElementById('bosero-summary').innerHTML=rows?table(['Bosero','Total utang','Payments','Outstanding'],rows):empty('No Bosero utang recorded.');const ledger=[...db.releases.filter(x=>x.mode==='utang').map(x=>({...x,kind:'Utang',amount:x.total,detail:(fishById(x.fishId)?.name||'Fish')+' · '+kg(x.kg)})),...db.payments.map(x=>({...x,kind:'Payment',amount:x.amount,detail:x.method||'Payment'}))].sort((a,b)=>String(b.date||'').localeCompare(String(a.date||'')));let ledgerSortKey='datetime',ledgerSortDirection='desc';const renderLedger=()=>{const query=String(document.getElementById('bosero-ledger-search')?.value||'').trim().toLowerCase();const filtered=ledger.filter(x=>{const member=memberById(boseroIdOf(x));const searchable=[x.bosero,member?.firstName,member?.lastName,memberNickname(member||{}),member?.id].join(' ').toLowerCase();return !query||searchable.includes(query)});const sortValue=x=>{const member=memberById(boseroIdOf(x)),op=opById(x.operationId);return ({datetime:new Date(x.createdAt||x.date||0).getTime()||0,bosero:memberNickname(member||{})||member?.firstName||x.bosero||'',operation:op?(op.location||''):'',type:x.kind||'',details:x.detail||'',amount:Number(x.amount)||0})[ledgerSortKey]};filtered.sort((a,b)=>{const av=sortValue(a),bv=sortValue(b),cmp=typeof av==='number'?av-bv:String(av).localeCompare(String(bv),undefined,{numeric:true});return cmp*(ledgerSortDirection==='asc'?1:-1)});const cols=[['datetime','Date & time',false],['bosero','Bosero',false],['operation','Fishing operation',false],['type','Type',false],['details','Details',false],['amount','Amount',true]];const body=filtered.map(x=>{const member=memberById(boseroIdOf(x)),op=opById(x.operationId),stamp=x.createdAt&&!Number.isNaN(new Date(x.createdAt).getTime())?new Date(x.createdAt):null,dateTime=stamp?new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit',hour12:true}).format(stamp):displayDate(x.date);return '<tr><td>'+esc(dateTime)+'</td><td>'+esc(memberNickname(member||{})||member?.firstName||x.bosero||'—')+'</td><td>'+esc(op?op.location+' · '+displayDate(op.date):'—')+'</td><td>'+(x.kind==='Utang'?'<span class="badge-warn badge-soft">Utang</span>':'<span class="badge-soft">Payment</span>')+'</td><td>'+esc(x.detail)+'</td><td class="number">'+money(x.amount)+'</td></tr>'}).join('');const host=document.getElementById('bosero-ledger');host.innerHTML=filtered.length?'<table class="data-table bosero-ledger-table"><colgroup><col class="ledger-col-datetime"><col class="ledger-col-bosero"><col class="ledger-col-operation"><col class="ledger-col-type"><col class="ledger-col-details"><col class="ledger-col-amount"></colgroup><thead><tr>'+cols.map(([key,label,numeric])=>'<th class="'+(numeric?'number ':'')+'"><button type="button" class="ledger-sort-button" data-ledger-sort="'+key+'">'+label+' <span>'+(ledgerSortKey===key?(ledgerSortDirection==='asc'?'↑':'↓'):'↕')+'</span></button></th>').join('')+'</tr></thead><tbody>'+body+'</tbody></table>':empty(query?'No ledger entries match this Bosero search.':'No Bosero ledger entries.');host.querySelectorAll('[data-ledger-sort]').forEach(button=>button.addEventListener('click',()=>{const key=button.dataset.ledgerSort;if(ledgerSortKey===key)ledgerSortDirection=ledgerSortDirection==='asc'?'desc':'asc';else{ledgerSortKey=key;ledgerSortDirection=key==='datetime'?'desc':'asc'}renderLedger()}));};const searchInput=document.getElementById('bosero-ledger-search'),searchDialog=document.getElementById('ledger-search-dialog'),openSearch=document.getElementById('open-ledger-search'),clearSearch=document.getElementById('clear-ledger-search'),filterLabel=document.getElementById('ledger-filter-label');const syncFilter=()=>{const active=!!searchInput.value.trim();filterLabel.textContent=active?'Filtered: '+searchInput.value.trim():'Search Bosero ledger';clearSearch.hidden=!active};const suggestions=document.getElementById('ledger-search-suggestions');const showSuggestions=()=>{const q=searchInput.value.trim().toLocaleLowerCase();const matches=masterlistMembers.filter(m=>(memberName(m)+' '+memberNickname(m)+' '+m.id).toLocaleLowerCase().includes(q)).slice(0,6);suggestions.innerHTML=matches.length?'<div class="ledger-suggestions-caption">'+(q?'Matching Boseros':'Suggested Boseros')+'</div>'+matches.map(m=>'<button type="button" class="ledger-suggestion" data-ledger-member="'+esc(m.id)+'"><span class="ledger-suggestion-avatar">'+esc((memberNickname(m)||m.firstName||'?').slice(0,1).toUpperCase())+'</span><span class="ledger-suggestion-name"><strong>'+esc(memberNickname(m)||memberName(m))+'</strong><small>'+esc(memberName(m))+' · '+esc(m.id)+'</small></span><span class="ledger-suggestion-arrow">↗</span></button>').join(''):'<div class="ledger-suggestions-empty">No matching Bosero found.</div>';};searchInput?.addEventListener('input',()=>{renderLedger();showSuggestions()});suggestions?.addEventListener('click',e=>{const item=e.target.closest('[data-ledger-member]');if(!item)return;const m=memberById(item.dataset.ledgerMember);if(!m)return;searchInput.value=memberNickname(m)||memberName(m);renderLedger();syncFilter();suggestions.innerHTML='';searchDialog.close()});openSearch?.addEventListener('click',()=>{searchDialog.showModal();showSuggestions();searchInput.focus()});document.getElementById('cancel-ledger-search')?.addEventListener('click',()=>searchDialog.close());document.getElementById('apply-ledger-search')?.addEventListener('click',()=>{renderLedger();syncFilter();searchDialog.close()});clearSearch?.addEventListener('click',()=>{searchInput.value='';renderLedger();syncFilter();showSuggestions()});searchDialog?.addEventListener('click',e=>{if(e.target===searchDialog)searchDialog.close()});syncFilter();renderLedger(); }
let selectedUtangIds=new Set();
function renderPaymentUtangPicker(){
 const id=document.getElementById('payment-bosero').value,rows=id?boseroUtangRows(id):[],host=document.getElementById('payment-utang-list');
 if(!host)return;
 host.innerHTML=rows.length?rows.map(x=>'<label class="payment-utang-option"><input type="checkbox" data-payment-utang="'+esc(x.id)+'" '+(selectedUtangIds.has(x.id)?'checked':'')+'><span class="payment-utang-copy"><strong>'+esc(fishById(x.fishId)?.name||'Fish')+' · '+kg(x.kg)+'</strong><small>'+esc(opById(x.operationId)?.location||'Fishing operation')+' · '+esc(displayDateTime(x))+'</small></span><strong class="payment-utang-balance">'+money(x.balance)+'</strong></label>').join(''):'<div class="empty-state">No pending utang for this Bosero.</div>';
 const valid=new Set(rows.map(x=>x.id));selectedUtangIds=new Set([...selectedUtangIds].filter(x=>valid.has(x)));
 syncPaymentSelection();
}
function syncPaymentSelection(){
 const id=document.getElementById('payment-bosero').value,rows=id?boseroUtangRows(id):[],selected=rows.filter(x=>selectedUtangIds.has(x.id)),total=selected.reduce((s,x)=>s+x.balance,0),amount=document.getElementById('payment-amount');
 document.getElementById('payment-selected-count').textContent=selected.length+' selected';
 document.getElementById('payment-selected-total').textContent=money(total);
 document.getElementById('payment-selected-total').dataset.amount=String(total);
 const modalTotal=document.getElementById('payment-selected-total-modal');if(modalTotal)modalTotal.textContent=money(total);
 if(!amount.dataset.touched)amount.value=total?total.toFixed(2):'';
 updatePaymentChange();
}
function updatePaymentChange(){
 const outstandingAmount=Number(document.getElementById('payment-selected-total').dataset.amount)||0,given=Math.max(0,Number(document.getElementById('payment-amount').value)||0),applied=Math.min(given,outstandingAmount),change=Math.max(0,given-outstandingAmount),remaining=Math.max(0,outstandingAmount-applied);
 document.getElementById('payment-applied-amount').textContent=money(applied);
 document.getElementById('payment-change').textContent=money(change);
 const remainingEl=document.getElementById('payment-remaining-balance');if(remainingEl)remainingEl.textContent=money(remaining);
}
document.getElementById('payment-bosero')?.addEventListener('change',()=>{selectedUtangIds.clear();document.getElementById('payment-amount').dataset.touched='';renderPaymentUtangPicker()});
renderPaymentUtangPicker();
document.getElementById('payment-utang-list')?.addEventListener('change',e=>{const cb=e.target.closest('[data-payment-utang]');if(!cb)return;if(cb.checked)selectedUtangIds.add(cb.dataset.paymentUtang);else selectedUtangIds.delete(cb.dataset.paymentUtang);syncPaymentSelection()});
document.getElementById('payment-amount')?.addEventListener('input',e=>{e.target.dataset.touched='1';updatePaymentChange()});
if(document.getElementById('payment-form'))document.getElementById('payment-form').onsubmit=async e=>{
 e.preventDefault();
 const boseroMember=memberById(document.getElementById('payment-bosero').value),bosero=boseroMember?memberName(boseroMember):'',boseroId=boseroMember?.id||'',amount=Number(document.getElementById('payment-amount').value),selected=boseroUtangRows(boseroId).filter(x=>selectedUtangIds.has(x.id)),selectedTotal=selected.reduce((s,x)=>s+x.balance,0);
 if(!boseroMember||!selected.length)return toast('Select at least one pending utang for this payment.');
 if(!(amount>0))return toast('Enter an amount received greater than zero.');
 const appliedAmount=Math.min(amount,selectedTotal),changeAmount=Math.max(0,amount-selectedTotal),remainingBalance=Math.max(0,selectedTotal-appliedAmount);
 let remainingAmount=appliedAmount;const allocations=[];
 for(const row of selected){if(remainingAmount<=0.001)break;const applied=Math.min(row.balance,remainingAmount);if(applied>0){allocations.push({releaseId:row.id,amount:Math.round(applied*100)/100});remainingAmount=Math.round((remainingAmount-applied)*100)/100;}}
 const payment={id:uid(),bosero,boseroId,amount:Math.round(appliedAmount*100)/100,cashReceived:Math.round(amount*100)/100,change:Math.round(changeAmount*100)/100,allocations,date:document.getElementById('payment-date').value,method:document.getElementById('payment-method').value,remarks:document.getElementById('payment-remarks').value,createdAt:new Date().toISOString()};
 db.payments.unshift(payment);const saved=await save();
 if(saved){e.target.reset();document.getElementById('payment-date').value=today();selectedUtangIds.clear();document.getElementById('payment-amount').dataset.touched='';renderPaymentUtangPicker();toast('Payment recorded. Amount paid: '+money(appliedAmount)+'. Remaining utang: '+money(remainingBalance)+'. Change: '+money(changeAmount));}
};
document.getElementById('fish-form').onsubmit=async e=>{e.preventDefault();const name=document.getElementById('fish-name').value.trim();const price=Number(document.getElementById('fish-price').value);if(!name)return toast('Enter a fish type.');if(!Number.isFinite(price)||price<0)return toast('Enter a valid price.');if(db.fishTypes.some(x=>normalizeFishName(x.name)===normalizeFishName(name)))return toast('Fish type already exists.');const fish={id:uid(),name,price};db.fishTypes.push(fish);const saved=await save();if(!saved){db.fishTypes=db.fishTypes.filter(x=>x.id!==fish.id);render();return;}e.target.reset();toast('Fish type saved successfully on this device.')};

// Photo import: OCR reads fish names and prices, then lets the user review before saving.
let fishImportRows=[];
const fishPhoto=document.getElementById('fish-photo');
const fishScanStatus=document.getElementById('fish-scan-status');
const fishImportPreview=document.getElementById('fish-import-preview');
const normalizeFishName=s=>String(s||'').toLocaleLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]/g,'');
function parseFishPriceLines(text){
  const found=[],seen=new Set();
  const cleanName=value=>String(value||'').replace(/^[^A-Za-zÀ-ÿ]+/,'').replace(/[^A-Za-zÀ-ÿ' -]+$/,'').replace(/\s+/g,' ').trim();
  for(const raw of String(text||'').split(/\r?\n/)){
    const line=raw.replace(/[|]/g,' ').replace(/[•·]/g,' ').replace(/\s+/g,' ').trim();
    if(!line||/^(fish|fish type|price|price list|name|species|per kg|php|total)$/i.test(line))continue;
    // Support prices before or after the fish name, currency symbols, and common OCR substitutions.
    const candidates=[...line.matchAll(/(?:₱|P|PHP)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)|([0-9][0-9,]*(?:\.[0-9]{1,2})?)(?=\s*(?:\/\s*(?:kg|kilo)|per\s*kg|$))/gi)];
    if(!candidates.length)continue;
    const match=candidates[candidates.length-1];
    const price=Number((match[1]||match[2]||'').replace(/,/g,''));
    let name=cleanName(line.slice(0,match.index)+' '+line.slice(match.index+match[0].length).replace(/^\s*(?:per\s*kg|\/\s*kg)\s*/i,''));
    name=name.replace(/\b(?:fish|type|price|per kg)\b/ig,' ').replace(/^[\d.)\s-]+/,'').trim();
    if(name.length<2||name.length>60||!Number.isFinite(price)||price<0||/^(total|subtotal|date|contact|phone|address|kg|kilo)$/i.test(name))continue;
    const key=normalizeFishName(name);
    if(!key||seen.has(key))continue;
    seen.add(key);found.push({name,price,selected:true,duplicate:false});
  }
  return found;
}
async function recognizeFishPriceImage(source,onProgress){
  const image=source instanceof Blob?await createImageBitmap(source):await createImageBitmap(source);
  const canvas=document.createElement('canvas'),scale=Math.max(2,Math.min(3,1800/Math.max(image.width,image.height)));
  canvas.width=Math.round(image.width*scale);canvas.height=Math.round(image.height*scale);
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(image,0,0,canvas.width,canvas.height);
  const pixels=ctx.getImageData(0,0,canvas.width,canvas.height),data=pixels.data;
  // Grayscale + contrast stretch helps phone photos, marker writing and printed price boards.
  let min=255,max=0;
  for(let i=0;i<data.length;i+=4){const v=Math.round(data[i]*.299+data[i+1]*.587+data[i+2]*.114);data[i]=data[i+1]=data[i+2]=v;if(v<min)min=v;if(v>max)max=v}
  const range=Math.max(1,max-min);
  for(let i=0;i<data.length;i+=4){const v=Math.max(0,Math.min(255,Math.round((data[i]-min)*255/range)));data[i]=data[i+1]=data[i+2]=v}
  ctx.putImageData(pixels,0,0);
  const results=[];
  for(const mode of [6,11,4]){
    const result=await Tesseract.recognize(canvas,'eng',{logger:m=>{if(m.status==='recognizing text')onProgress?.(Math.round((m.progress||0)*100),mode)},tessedit_pageseg_mode:mode,preserve_interword_spaces:'1'});
    const rows=parseFishPriceLines(result.data.text);
    results.push({rows,text:result.data.text,confidence:result.data.confidence||0});
  }
  image.close?.();
  results.sort((a,b)=>b.rows.length-a.rows.length||b.confidence-a.confidence);
  return results[0];
}
function refreshFishImportPreview(){
  const seen=new Set(db.fishTypes.map(f=>normalizeFishName(f.name)));
  fishImportRows.forEach(row=>{const key=normalizeFishName(row.name);row.duplicate=seen.has(key);if(row.duplicate)row.selected=false;else if(!row._touched)row.selected=true;seen.add(key)});
  if(!fishImportRows.length){fishImportPreview.hidden=true;fishImportPreview.innerHTML='';return}
  fishImportPreview.hidden=false;
  const rows=fishImportRows.map((r,i)=>'<tr><td><input type="checkbox" data-import-check="'+i+'" '+(r.selected?'checked':'')+' '+(r.duplicate?'disabled':'')+' aria-label="Import '+esc(r.name)+'"></td><td><input class="fish-import-name" data-import-name="'+i+'" value="'+esc(r.name)+'" '+(r.duplicate?'disabled':'')+'></td><td><input class="fish-import-price" data-import-price="'+i+'" type="number" min="0" step="0.01" value="'+r.price+'" '+(r.duplicate?'disabled':'')+'></td><td>'+(r.duplicate?'<span class="fish-duplicate">Already exists</span>':'<span class="fish-new">New</span>')+'</td></tr>').join('');
  const count=fishImportRows.filter(r=>r.selected&&!r.duplicate).length;
  fishImportPreview.innerHTML='<div class="fish-preview-heading"><strong>Review detected fish</strong><span>'+count+' ready to import</span></div><div class="table-wrap"><table class="data-table fish-import-table"><thead><tr><th>Import</th><th>Fish type</th><th>Price/kg (₱)</th><th>Status</th></tr></thead><tbody>'+rows+'</tbody></table></div><div class="fish-import-actions"><button type="button" class="btn btn-outline-light btn-sm" id="fish-import-cancel">Cancel</button><button type="button" class="btn btn-primary btn-sm" id="fish-import-save" '+(count?'':'disabled')+'>Import selected fish</button></div>';
  fishImportPreview.querySelectorAll('[data-import-check]').forEach(el=>el.onchange=()=>{fishImportRows[Number(el.dataset.importCheck)].selected=el.checked;refreshFishImportPreview()});
  fishImportPreview.querySelectorAll('[data-import-name]').forEach(el=>el.onchange=()=>{const row=fishImportRows[Number(el.dataset.importName)];row.name=el.value;row._touched=true;refreshFishImportPreview()});
  fishImportPreview.querySelectorAll('[data-import-price]').forEach(el=>el.oninput=()=>{fishImportRows[Number(el.dataset.importPrice)].price=Number(el.value)});
  fishImportPreview.querySelector('#fish-import-cancel').onclick=()=>{fishImportRows=[];refreshFishImportPreview();fishScanStatus.textContent='Choose another photo whenever you’re ready.'};
  fishImportPreview.querySelector('#fish-import-save').onclick=()=>{
    const chosen=fishImportRows.filter(r=>r.selected&&!r.duplicate&&r.name.trim()&&Number.isFinite(Number(r.price))&&Number(r.price)>=0);
    if(!chosen.length)return toast('Select at least one valid fish type.');
    const added=[];
    chosen.forEach(r=>{if(db.fishTypes.some(f=>normalizeFishName(f.name)===normalizeFishName(r.name)))return;db.fishTypes.push({id:uid(),name:r.name.trim(),price:Number(r.price)});added.push(r.name.trim())});
    if(!added.length)return toast('All selected fish types already exist.');
    save();fishImportRows=[];refreshFishImportPreview();fishScanStatus.textContent=added.length+' fish type(s) imported. Existing fish types were skipped.';toast(added.length+' fish type(s) imported.');
  };
}

// Live camera scanning, similar to a QR scanner. OCR runs on a captured frame.
fishCamera=document.getElementById('fish-camera');
fishCameraStart=document.getElementById('fish-camera-start');
fishCameraScan=document.getElementById('fish-camera-scan');
fishCameraStop=document.getElementById('fish-camera-stop');
fishCameraPlaceholder=document.getElementById('fish-camera-placeholder');
// Run initial navigation only after camera bindings exist; nav() may stop the camera.
nav(pageFromPath(),false);
async function startFishCamera(){
  if(!navigator.mediaDevices?.getUserMedia){fishScanStatus.textContent='Camera access is unavailable in this browser. Use Upload a photo instead.';return}
  try{
    stopFishCamera();
    fishCameraStream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1080}}});
    fishCamera.srcObject=fishCameraStream;
    await fishCamera.play();
    fishCameraPlaceholder.hidden=true;
    fishCamera.classList.add('is-active');
    fishCameraStart.disabled=true;fishCameraScan.disabled=false;fishCameraStop.disabled=false;
    fishScanStatus.textContent='Camera ready. Keep the full board inside the guide and tap Scan price board.';
  }catch(err){
    stopFishCamera();
    fishScanStatus.textContent=err.name==='NotAllowedError'?'Camera permission was denied. Allow camera access in your browser settings, or upload a photo instead.':'Could not start the camera. Check that no other app is using it, or upload a photo instead.';
  }
}
function stopFishCamera(){
  if(fishCameraStream)fishCameraStream.getTracks().forEach(track=>track.stop());
  fishCameraStream=null;
  const camera=document.getElementById('fish-camera'),placeholder=document.getElementById('fish-camera-placeholder'),start=document.getElementById('fish-camera-start'),scan=document.getElementById('fish-camera-scan'),stop=document.getElementById('fish-camera-stop');
  if(camera){camera.pause();camera.srcObject=null;camera.classList.remove('is-active')}
  if(placeholder)placeholder.hidden=false;
  if(start)start.disabled=false;
  if(scan)scan.disabled=true;
  if(stop)stop.disabled=true;
}
async function scanFishBoard(){
  if(!fishCameraStream||!fishCamera.videoWidth)return;
  if(!window.Tesseract){fishScanStatus.textContent='Text scanner is still loading. Please try again.';return}
  fishCameraScan.disabled=true;
  fishScanStatus.textContent='Capturing board and reading fish names and prices…';
  try{
    const canvas=document.createElement('canvas');
    canvas.width=fishCamera.videoWidth;canvas.height=fishCamera.videoHeight;
    const ctx=canvas.getContext('2d');
    ctx.drawImage(fishCamera,0,0,canvas.width,canvas.height);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',0.92));
    if(!blob)throw new Error('Could not capture camera frame');
    const result=await Tesseract.recognize(blob,'eng',{logger:m=>{if(m.status==='recognizing text')fishScanStatus.textContent='Reading board… '+Math.round((m.progress||0)*100)+'%'}});
    fishImportRows=parseFishPriceLines(result.data.text);
    const duplicates=fishImportRows.filter(r=>db.fishTypes.some(f=>normalizeFishName(f.name)===normalizeFishName(r.name))).length;
    if(!fishImportRows.length){fishScanStatus.textContent='No fish and price pairs found. Move closer, reduce glare, keep the whole board visible, and scan again.';return}
    fishScanStatus.textContent='Found '+fishImportRows.length+' possible fish entries; '+duplicates+' already exist. Review the results below before importing.';
    refreshFishImportPreview();
  }catch(err){fishScanStatus.textContent='Could not read the board clearly. Adjust the camera and scan again.'}
  finally{fishCameraScan.disabled=!fishCameraStream}
}
fishCameraStart?.addEventListener('click',startFishCamera);
fishCameraScan?.addEventListener('click',scanFishBoard);
fishCameraStop?.addEventListener('click',()=>{stopFishCamera();if(fishScanStatus)fishScanStatus.textContent='Camera stopped.'});

fishPhoto.addEventListener('change',async()=>{
  const file=fishPhoto.files?.[0];if(!file)return;
  fishImportRows=[];refreshFishImportPreview();
  if(!/^image\//i.test(file.type))return fishScanStatus.textContent='Please choose an image file.';
  if(!window.Tesseract)return fishScanStatus.textContent='Photo scanning is unavailable. Please refresh and try again.';
  fishScanStatus.textContent='Reading photo… this may take a little while.';
  try{
    const result=await Tesseract.recognize(file,'eng',{logger:m=>{if(m.status==='recognizing text')fishScanStatus.textContent='Reading photo… '+Math.round((m.progress||0)*100)+'%'}});
    fishImportRows=parseFishPriceLines(result.data.text);
    const duplicates=fishImportRows.filter(r=>db.fishTypes.some(f=>normalizeFishName(f.name)===normalizeFishName(r.name))).length;
    if(!fishImportRows.length){fishScanStatus.textContent='No fish name and price pairs were detected. Try a clearer, well-lit photo with the full list visible.';return}
    fishScanStatus.textContent='Detected '+fishImportRows.length+' fish type(s). '+duplicates+' duplicate(s) will be skipped. Review the names and prices before importing.';
    refreshFishImportPreview();
  }catch(err){fishScanStatus.textContent='Could not read this photo. Try another clear image.'}
  finally{fishPhoto.value=''}
});
function renderFish(){const rows=db.fishTypes.map(f=>'<tr><td>'+esc(f.name)+'</td><td class="number">'+money(f.price)+'</td><td><button class="btn btn-sm btn-outline-light" data-edit-fish="'+f.id+'">Edit price</button></td></tr>').join('');document.getElementById('fish-types-table').innerHTML=rows?table(['Fish type','Default price/kg','Action'],rows):empty('Add your fish types and prices to get started.');document.getElementById('fish-types-table').querySelectorAll('[data-edit-fish]').forEach(b=>b.onclick=()=>{const f=fishById(b.dataset.editFish),v=prompt('New default price per kg for '+f.name,f.price);if(v===null)return;if(!Number.isFinite(Number(v))||Number(v)<0)return toast('Enter a valid price.');f.price=Number(v);save();toast('Default price updated. Existing records keep their saved prices.')})}
function table(head,body){return '<table class="data-table"><thead><tr>'+head.map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+body+'</tbody></table>'}
function empty(s){return '<div class="empty-state">'+s+'</div>'}
function renderDashboard(){const total=db.operations.reduce((s,o)=>s+o.lines.reduce((a,l)=>a+l.kg,0),0),avail=db.allocations.reduce((s,a)=>s+remaining(a.operationId,a.fishId),0),boseroIds=[...new Set(db.releases.filter(x=>x.mode==='utang').map(boseroIdOf))],utang=boseroIds.reduce((s,id)=>s+outstanding(id),0);document.getElementById('stat-catch').textContent=kg(total);document.getElementById('stat-available').textContent=kg(avail);document.getElementById('stat-cash').textContent=money(cashCollected());document.getElementById('stat-utang').textContent=money(utang);const events=[...db.operations.map(x=>({date:x.date,createdAt:x.createdAt,type:'Fish catch',detail:x.location,amount:x.lines.reduce((s,l)=>s+l.kg,0)+' kg'})),...db.releases.map(x=>({date:x.date,createdAt:x.createdAt,type:x.mode==='sale'?'Fish sale':'Bosero utang',detail:x.mode==='utang'?boseroActivityName(x):fishById(x.fishId)?.name||'Fish',amount:money(x.total)})),...db.payments.map(x=>({date:x.date,createdAt:x.createdAt,type:'Bosero payment',detail:x.bosero,amount:money(x.amount)}))].sort((a,b)=>String(b.createdAt||b.date).localeCompare(String(a.createdAt||a.date))).slice(0,8);document.getElementById('recent-activity').innerHTML=events.length?table(['Date & time','Activity','Details','Amount'],events.map(x=>'<tr><td>'+esc(displayDateTime(x))+'</td><td>'+esc(x.type)+'</td><td>'+esc(x.detail)+'</td><td class="number">'+esc(x.amount)+'</td></tr>').join('')):empty('No activity recorded yet.')}
function renderReport(){const period=document.getElementById('report-period').value,date=document.getElementById('report-date').value||today(),d=new Date(date+'T12:00:00');let start=new Date(d),end=new Date(d);if(period==='weekly'){const day=(d.getDay()+6)%7;start.setDate(d.getDate()-day);end.setDate(start.getDate()+6)}else if(period==='monthly'){start=new Date(d.getFullYear(),d.getMonth(),1);end=new Date(d.getFullYear(),d.getMonth()+1,0)}const key=x=>x>=todayDate(start)&&x<=todayDate(end);const within=x=>key(x.date);const releases=db.releases.filter(within),payments=db.payments.filter(within),ops=db.operations.filter(within);const cashSales=releases.filter(x=>x.mode==='sale').reduce((s,x)=>s+x.paid,0),utang=releases.filter(x=>x.mode==='utang').reduce((s,x)=>s+x.total,0),paid=payments.reduce((s,x)=>s+x.amount,0),gross=releases.filter(x=>x.mode==='sale').reduce((s,x)=>s+x.total,0),caught=ops.reduce((s,o)=>s+o.lines.reduce((a,l)=>a+l.kg,0),0);const label=period==='daily'?'Daily':period==='weekly'?'Weekly':'Monthly';document.getElementById('report-output').innerHTML='<div class="report-title"><h3>GUFA '+label+' Fish & Treasurer Report</h3><p>'+displayDate(todayDate(start))+' to '+displayDate(todayDate(end))+'</p></div><div class="report-cards">'+[['Total catch',kg(caught)],['Gross cash sales',money(gross)],['Cash received from sales',money(cashSales)],['Bosero payments received',money(paid)],['Total cash collected',money(cashSales+paid)],['New Bosero utang',money(utang)],['Fish sales quantity',kg(releases.filter(x=>x.mode==='sale').reduce((s,x)=>s+x.kg,0))],['Bosero credit quantity',kg(releases.filter(x=>x.mode==='utang').reduce((s,x)=>s+x.kg,0))]].map(x=>'<div class="report-kpi"><small>'+x[0]+'</small><b>'+x[1]+'</b></div>').join('')+'</div><div class="report-section"><h4>Fish released during period</h4>'+(releases.length?table(['Date','Type','Fish','KG','Price/kg','Total','Cash received'],releases.map(x=>'<tr><td>'+esc(displayDateTime(x))+'</td><td>'+ (x.mode==='sale'?'Cash sale':'Bosero utang')+'</td><td>'+esc(fishById(x.fishId)?.name||'')+'</td><td class="number">'+kg(x.kg)+'</td><td class="number">'+money(x.price)+'</td><td class="number">'+money(x.total)+'</td><td class="number">'+money(x.paid)+'</td></tr>').join('')):empty('No fish released in this period.'))+'</div><div class="report-section"><h4>Bosero payments received</h4>'+(payments.length?table(['Date','Bosero','Method','Amount'],payments.map(x=>'<tr><td>'+esc(displayDateTime(x))+'</td><td>'+esc(x.bosero)+'</td><td>'+esc(x.method)+'</td><td class="number">'+money(x.amount)+'</td></tr>').join('')):empty('No Bosero payments in this period.'))+'</div>'; }
function todayDate(d){return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')}
function displayDate(value){if(!value)return '';const parts=String(value).slice(0,10).split('-').map(Number);if(parts.length!==3||parts.some(Number.isNaN))return String(value);return new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric'}).format(new Date(parts[0],parts[1]-1,parts[2]))}
function displayDateTime(record){if(record?.createdAt){const date=new Date(record.createdAt);if(!Number.isNaN(date.getTime()))return new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit',hour12:true}).format(date)}return displayDate(record?.date)}
document.getElementById('report-period').onchange=renderReport;document.getElementById('report-date').onchange=renderReport;document.getElementById('print-report').onclick=()=>window.print();
const exportBackupButton=document.getElementById('export-backup');if(exportBackupButton)exportBackupButton.onclick=()=>{const blob=new Blob([JSON.stringify(db,null,2)],{type:'application/json'}),a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='gufa-treasurer-backup-'+today()+'.json';a.click();URL.revokeObjectURL(a.href)};const shareDashboardButton=document.getElementById('share-dashboard');if(shareDashboardButton)shareDashboardButton.onclick=async()=>{const button=document.getElementById('share-dashboard');const original=button.innerHTML;button.disabled=true;button.innerHTML='Preparing…';let objectUrl='';try{if(typeof window.html2canvas!=='function')throw new Error('The image library did not load. Check your connection and try again.');const dashboard=document.getElementById('page-dashboard');const canvas=await window.html2canvas(dashboard,{backgroundColor:'#090f17',scale:Math.min(2,window.devicePixelRatio||1),useCORS:true,logging:false,scrollX:0,scrollY:0,windowWidth:Math.max(dashboard.scrollWidth,window.innerWidth),windowHeight:Math.max(dashboard.scrollHeight,dashboard.offsetHeight)});const blob=await new Promise((resolve,reject)=>{canvas.toBlob(result=>result?resolve(result):reject(new Error('The dashboard image could not be created.')),'image/png')});const file=new File([blob],'gufa-dashboard-'+today()+'.png',{type:'image/png'});if(navigator.share&&(!navigator.canShare||navigator.canShare({files:[file]}))){try{await navigator.share({files:[file],title:'GUFA Fishery Management Dashboard',text:'GUFA Fishery Management System — Dashboard'});toast('Dashboard image shared.')}catch(shareError){if(shareError?.name==='AbortError')return;console.warn('Native sharing unavailable; downloading image instead:',shareError);objectUrl=URL.createObjectURL(blob);const link=document.createElement('a');link.href=objectUrl;link.download=file.name;document.body.appendChild(link);link.click();link.remove();toast('Sharing is not supported here. Dashboard image downloaded — attach it in Messenger.')}}else{objectUrl=URL.createObjectURL(blob);const link=document.createElement('a');link.href=objectUrl;link.download=file.name;document.body.appendChild(link);link.click();link.remove();toast('Dashboard image downloaded — open Messenger and attach it.')}}catch(error){console.error('Dashboard image export failed:',error);toast(error?.message||'Unable to create dashboard image. Please try again.')}finally{if(objectUrl)setTimeout(()=>URL.revokeObjectURL(objectUrl),30000);button.disabled=false;button.innerHTML=original}};
function refreshCatchFishOptions(){document.querySelectorAll('#catch-lines .entry-row select').forEach(select=>{const selected=select.value;select.innerHTML='<option value="">Select fish type</option>'+options(db.fishTypes,selected);if(selected&&!db.fishTypes.some(fish=>fish.id===selected))select.value='';});}
function render(){refreshCatchFishOptions();renderPendingTransactions();renderDashboard();renderCatch();renderAllocation();renderReleases();renderBosero();renderFish();if(document.getElementById('page-reports').classList.contains('active'))renderReport()}
document.getElementById('catch-date').value=today();document.getElementById('release-date').value=today();document.getElementById('payment-date').value=today();document.getElementById('report-date').value=today();
setStorageStatus('CHECKING LOCAL DATA');
load().then(data=>{
  db={...structuredClone(seed),...data};
  storageReady=true;
  addCatchRow();
  setInitialOperationName();
  render();
  // Populate selectors only after saved local data has loaded.
  releaseOperationOptions();
  releaseFishOptions();
  applyReleasePrefill();
  setStorageStatus('LOCAL DATA LOADED');
}).catch(error=>{
  storageReady=false;
  console.error('GFMS load failed:',error);
  setStorageStatus('STORAGE ERROR',error?.message||'Unable to read local data.');
  lockDataEntry();
  toast(error?.message||'Unable to read saved data. Existing data has been protected.');
});
})();