'use strict';
const Finance = (() => {
  const tables = ['accounts','pockets','sources','categories','bills','goals','requests','users'];
  const empty = () => Object.fromEntries([...tables,'tx','audit'].map(k => [k, []]));
  const today = () => new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  function need(condition, message) { if (!condition) throw new Error(message); }
  function amount(value, zero = false) {
    const n = Number(value);
    need(Number.isSafeInteger(n) && n >= (zero ? 0 : 1) && n <= 1e12, 'Nominal rupiah tidak valid.');
    return n;
  }
  function name(v) {
    const s = String(v ?? '').trim();
    need(s.length > 0 && s.length <= 160, 'Isi nama atau alasan, maksimal 160 karakter.');
    return s;
  }
  function date(v) {
    const d = new Date(v + 'T00:00:00Z');
    need(/^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(+d) && d.toISOString().slice(0,10) === v, 'Tanggal tidak valid.');
    return v;
  }
  const find = (rows,id) => rows.find(row => row.id === id);
  function get(rows,id) {
    const row = find(rows,id);
    need(row,'Data yang dipilih sudah tidak tersedia.');
    return row;
  }
  function summary(s, month = today().slice(0,7), checkpoint) {
    const accounts = Object.fromEntries(s.accounts.map(a => [a.id,a.opening]));
    const pockets = Object.fromEntries(s.pockets.map(p => [p.id,{balance:0,allocated:0,spent:0}]));
    const pool = {home:0,business:0};
    let previous = '';
    for (const t of [...s.tx].sort((a,b) => a.date.localeCompare(b.date))) {
      const period = t.date.slice(0,7);
      if (period > month) break;
      if (period !== previous) {
        for (const p of s.pockets) {
          const v = pockets[p.id];
          if (p.cycle === 'monthly') { pool[p.scope] += v.balance; v.balance = 0; }
          v.allocated = 0;
          v.spent = 0;
        }
        previous = period;
      }
      const n = t.amount;
      if (t.type === 'income') { accounts[t.account] += n; pool[t.scope] += n; }
      if (t.type === 'expense') { accounts[t.account] -= n; pockets[t.pocket].balance -= n; pockets[t.pocket].spent += n; }
      if (t.type === 'allocate') { pool[t.scope] -= n; pockets[t.pocket].balance += n; pockets[t.pocket].allocated += n; }
      if (t.type === 'accountTransfer') { accounts[t.account] -= n; accounts[t.to] += n; }
      if (t.type === 'pocketTransfer') { pockets[t.pocket].balance -= n; pockets[t.to].balance += n; }
      if (checkpoint) checkpoint(t.id,accounts,pockets,pool);
    }
    if (previous !== month) for (const p of s.pockets) {
      const v = pockets[p.id];
      if (p.cycle === 'monthly') { pool[p.scope] += v.balance; v.balance = 0; }
      v.spent = 0;
      v.allocated = 0;
    }
    if (checkpoint) checkpoint('',accounts,pockets,pool);
    return {accounts,pockets,pool};
  }
  function plan(s, nominal, scope, period) {
    const balances = summary(s,period).pockets;
    let remaining = amount(nominal,true);
    const initial = remaining;
    return s.pockets.filter(p => p.scope === scope).sort((a,b) => a.priority-b.priority).map(p => {
      const target = Math.max(0,p.target - balances[p.id].balance - balances[p.id].spent);
      const rule = p.rule === 'percent' ? Math.floor(initial*p.value/100) : p.rule === 'fixed' ? p.value : target;
      const allocated = Math.min(rule,target,remaining);
      remaining -= allocated;
      return {id:p.id,name:p.name,allocated,short:target-allocated};
    });
  }
  function validateRevision(before, after, period) {
    const deficits = new Map();
    function inspect(accounts,pockets,pool,visit) {
      for (const [key,value] of Object.entries(accounts)) if (value < 0) visit('rekening:'+key,value);
      for (const [key,value] of Object.entries(pockets)) if (value.balance < 0) visit('kantong:'+key,value.balance);
      for (const [key,value] of Object.entries(pool)) if (value < 0) visit('dana:'+key,value);
    }
    summary(before,period,(id,accounts,pockets,pool) => {
      inspect(accounts,pockets,pool,(key,value)=>deficits.set(id+'|'+key,value));
    });
    summary(after,period,(id,accounts,pockets,pool) => {
      inspect(accounts,pockets,pool,(key,value)=>need(value >= (deficits.get(id+'|'+key) ?? 0),
        'Saldo '+key.split(':')[0]+' menjadi kurang akibat revisi. Periksa transaksi terkait.'));
    });
  }
  function allowed(actor, action) {
    if (action === 'reviseTx') return actor.role === 'owner';
    return actor.role === 'owner' || (actor.permissions || []).includes(action) ||
      ['expense','payBill','requestBudget','requestTransfer'].includes(action);
  }
  function apply(state, event) {
    const {id,action,actor,day} = event;
    const d = event.data || {};
    need(allowed(actor,action),'Aksi ini memerlukan hak akses Owner.');
    const s = JSON.parse(JSON.stringify(state));
    const period = day.slice(0,7);
    const balances = summary(s,period);
    const scope = d.scope === 'business' ? 'business' : 'home';
    const entryDate = d.date ? date(d.date) : day;
    need(entryDate.slice(0,7) === period && entryDate <= day,'Pencatatan tersedia untuk tanggal berjalan di bulan ini.');
    let count = 0;
    let revision;
    function tx(type, n, fields) {
      s.tx.push({id:id+'-'+(++count),date:entryDate,type,amount:n,by:actor.email,note:String(d.note || '').slice(0,160),...fields});
    }
    function allocate(p,n) {
      need(balances.pool[p.scope] >= n,'Dana belum terbagi tidak mencukupi.');
      balances.pool[p.scope] -= n;
      tx('allocate',n,{pocket:p.id,scope:p.scope});
    }
    function move(input) {
      const from = get(s.pockets,input.pocket), to = get(s.pockets,input.to), n = amount(input.amount);
      need(from.id !== to.id && from.scope === to.scope,'Pilih kantong berbeda pada lingkup yang sama.');
      need(balances.pockets[from.id].balance >= n,'Saldo kantong asal tidak mencukupi.');
      tx('pocketTransfer',n,{pocket:from.id,to:to.id,scope:from.scope,note:name(input.note)});
    }
    function budget(input, key) {
      const old = input.pocket ? get(s.pockets,input.pocket) : null;
      const cycle = input.cycle === 'accumulated' ? 'accumulated' : 'monthly';
      const selected = input.scope === 'business' ? 'business' : 'home';
      if (old) need(old.scope === selected && old.cycle === cycle,'Lingkup dan periode kantong yang sudah dibuat bersifat tetap.');
      const rule = ['percent','fixed'].includes(input.rule) ? input.rule : 'priority';
      const value = amount(input.value || 0,true);
      need(rule !== 'percent' || value <= 100,'Persentase maksimal 100%.');
      const row = {id:old?.id || key,name:name(input.name),target:amount(input.target),priority:amount(input.priority || 1),
        cycle,scope:selected,rule,value,category:input.category ? get(s.categories,input.category).id : ''};
      if (old) Object.assign(old,row); else s.pockets.push(row);
    }
    function expense(n, bill) {
      const a = get(s.accounts,d.account), p = get(s.pockets,d.pocket);
      need(a.scope === p.scope && (!bill || bill.scope === a.scope),'Rekening dan kantong harus berada pada lingkup yang sama.');
      need(balances.accounts[a.id] >= n,'Saldo rekening tidak mencukupi.');
      need(balances.pockets[p.id].balance >= n,'Saldo kantong tidak mencukupi. Pindahkan saldo atau ajukan mutasi.');
      tx('expense',n,{account:a.id,pocket:p.id,scope:a.scope,bill:bill?.id || '',attachment:event.attachment || ''});
    }
    switch (action) {
      case 'income': {
        const a = get(s.accounts,d.account), n = amount(d.amount);
        const source = get(s.sources,d.source);
        tx('income',n,{account:a.id,source:source.id,scope:a.scope});
        if (d.auto === 'yes') {
          balances.pool[a.scope] += n;
          for (const row of plan(s,n,a.scope,period)) if (row.allocated) allocate(get(s.pockets,row.id),row.allocated);
        }
        break;
      }
      case 'expense': expense(amount(d.amount)); break;
      case 'allocate': allocate(get(s.pockets,d.pocket),amount(d.amount)); break;
      case 'pocketTransfer': move(d); break;
      case 'accountTransfer': {
        const a = get(s.accounts,d.account), b = get(s.accounts,d.to), n = amount(d.amount);
        need(a.id !== b.id && a.scope === b.scope,'Pilih rekening berbeda pada lingkup yang sama.');
        need(balances.accounts[a.id] >= n,'Saldo rekening asal tidak mencukupi.');
        tx('accountTransfer',n,{account:a.id,to:b.id,scope:a.scope});
        break;
      }
      case 'account': {
        const old = d.account ? get(s.accounts,d.account) : null;
        const fields = {name:name(d.name),kind:['bank','cash','wallet'].includes(d.kind) ? d.kind : 'bank'};
        if (old) Object.assign(old,fields);
        else s.accounts.push({id,...fields,scope,opening:amount(d.opening || 0,true)});
        break;
      }
      case 'source': s.sources.push({id,name:name(d.name),kind:name(d.kind)}); break;
      case 'category': s.categories.push({id,name:name(d.name),parent:d.parent ? get(s.categories,d.parent).id : ''}); break;
      case 'budget': budget(d,id); break;
      case 'bill': {
        const installments = amount(d.installments || 1);
        need(installments <= 120,'Maksimal 120 pembayaran.');
        s.bills.push({id,name:name(d.name),scope,amount:amount(d.amount),due:date(d.due),remaining:installments,installments});
        break;
      }
      case 'payBill': {
        const b = get(s.bills,d.bill);
        need(b.remaining > 0,'Tagihan sudah lunas.');
        expense(b.amount,b);
        b.remaining--;
        if (b.remaining) {
          const [y,m,v] = b.due.split('-').map(Number);
          const next = new Date(Date.UTC(y,m,Math.min(v,new Date(Date.UTC(y,m+1,0)).getUTCDate())));
          b.due = next.toISOString().slice(0,10);
        }
        break;
      }
      case 'goal': {
        const p = get(s.pockets,d.pocket);
        need(p.cycle === 'accumulated','Pilih kantong akumulatif untuk target tabungan.');
        need(!s.goals.some(g => g.pocket === p.id),'Kantong sudah terhubung ke target.');
        s.goals.push({id,name:name(d.name),pocket:p.id,target:amount(d.target),due:date(d.due),emergency:d.emergency === 'yes',scope:p.scope});
        break;
      }
      case 'requestTransfer':
      case 'requestBudget': {
        const reason = name(d.note);
        if (action === 'requestTransfer') { move(d); s.tx.pop(); }
        else { const previous = JSON.parse(JSON.stringify(s.pockets)); budget(d,id); s.pockets = previous; }
        s.requests.push({id,action,data:d,reason,by:actor.email,status:'pending',date:day});
        break;
      }
      case 'review': {
        const r = get(s.requests,d.request);
        need(r.status === 'pending','Pengajuan sudah diproses.');
        need(['approve','reject'].includes(d.decision),'Keputusan tidak valid.');
        if (d.decision === 'approve') {
          if (r.action === 'requestTransfer') move(r.data); else budget(r.data,r.id);
        }
        r.status = d.decision === 'approve' ? 'approved' : 'rejected';
        r.reviewer = actor.email;
        break;
      }
      case 'reviseTx': {
        const row = get(s.tx,d.transaction);
        need((row.revision || '') === (d.expected || ''),'Data transaksi sudah direvisi. Sinkronkan lalu buka kembali.');
        const nextAmount = amount(d.amount);
        need(!row.bill || row.amount === nextAmount,'Tagihan yang sudah dibayar hanya mendukung revisi catatan.');
        const note = String(d.note ?? '').trim();
        need(note.length <= 160,'Isi catatan maksimal 160 karakter.');
        need(nextAmount !== row.amount || note !== (row.note || ''),'Data transaksi belum berubah.');
        revision = {transaction:row.id,reason:name(d.reason),before:{amount:row.amount,note:row.note || ''},
          after:{amount:nextAmount,note}};
        row.amount=nextAmount;
        row.note=note;
        row.revision=id;
        if (revision.before.amount !== nextAmount) validateRevision(state,s,period);
        break;
      }
      case 'user': {
        const email = name(d.email).toLowerCase();
        need(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),'Alamat email tidak valid.');
        const user = s.users.find(u => u.email === email);
        const permissions = ['income','allocate','accountTransfer','pocketTransfer','budget','bill','goal'].filter(p => d['perm_'+p] === 'yes');
        if (user) Object.assign(user,{name:name(d.name),permissions,active:d.active !== 'no'});
        else s.users.push({id,email,name:name(d.name),role:'member',permissions,active:d.active !== 'no'});
        break;
      }
      default: throw new Error('Aksi tidak dikenal.');
    }
    s.audit.push({id,date:day,action,by:actor.email,reference:d.transaction || d.request || d.pocket || d.bill || d.email || id,...(revision?{revision}:{})});
    return s;
  }
  return {empty,today,summary,plan,apply,allowed,tables};
})();
if (typeof module !== 'undefined') module.exports = Finance;
