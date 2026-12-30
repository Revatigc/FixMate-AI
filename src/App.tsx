import { useEffect, useMemo, useRef, useState } from 'react';
import { Activity, ArrowDownLeft, ArrowRight, AudioLines, Bot, Check, CheckCheck, ChevronDown, CircleHelp, Clock3, Droplets, FileText, Flame, Home, Mic, MicOff, MoreHorizontal, Plus, Send, Settings2, ShieldCheck, Sparkles, Volume2, Wrench, X } from 'lucide-react';

type Ticket = { id: string; issue: string; category: string; location: string; urgency: 'Low'|'Medium'|'High'; preferred_time: string; status: 'Open'|'In Progress'|'Resolved'; created_at: string };
type Draft = Omit<Ticket, 'id'|'status'|'created_at'>;
type Message = { role: 'assistant'|'user'; text: string; time: string };
const API = 'http://localhost:8000/api';
const now = () => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const fmtDate = (d: string) => new Date(d).toLocaleDateString([], { month: 'short', day: 'numeric' });

function App() {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [messages, setMessages] = useState<Message[]>([{ role: 'assistant', text: 'Hi Alex! Tell me what maintenance issue you’re experiencing. I’ll help get the details together and make sure your request reaches the right team.', time: now() }]);
  const [input, setInput] = useState('');
  const [draft, setDraft] = useState<Draft|null>(null);
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [language, setLanguage] = useState<'English'|'Hinglish'>('English');
  const [section, setSection] = useState<'assistant'|'requests'|'activity'>('assistant');
  const [apiReady, setApiReady] = useState(false);
  const [notice, setNotice] = useState('');
  const endRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<any>(null);
  const active = useMemo(() => tickets.filter(t => t.status !== 'Resolved'), [tickets]);

  async function refresh() {
    try { const r = await fetch(`${API}/tickets`); if (!r.ok) throw new Error(); setTickets(await r.json()); setApiReady(true); }
    catch { setApiReady(false); }
  }
  useEffect(() => { void refresh(); const timer = setInterval(() => void refresh(), 12000); return () => clearInterval(timer); }, []);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }, [messages, draft]);

  async function send(text = input) {
    const cleaned = text.trim(); if (!cleaned || busy) return;
    setInput(''); setDraft(null); setMessages(m => [...m, { role: 'user', text: cleaned, time: now() }]); setBusy(true);
    try {
      const r = await fetch(`${API}/assistant`, { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ text: cleaned, language }) });
      if (!r.ok) throw new Error('The assistant service is unavailable right now. Please try again.');
      const result = await r.json();
      setMessages(m => [...m, { role:'assistant', text:result.reply, time:now() }]); setDraft(result.draft);
    } catch (e) { setMessages(m => [...m, { role:'assistant', text:e instanceof Error ? e.message : 'Could not reach FixMate. Check that the local API is running.', time:now() }]); }
    finally { setBusy(false); }
  }
  async function createTicket() {
    if (!draft) return; setBusy(true);
    try {
      const r = await fetch(`${API}/tickets`, { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(draft) });
      const result = await r.json(); if (!r.ok) throw new Error(result.error || 'Could not submit your request.');
      setTickets(t => [result, ...t]); setDraft(null); setMessages(m => [...m, { role:'assistant', text:`Your request is in. I’ve created ticket ${result.id} and sent it to the maintenance team. You can follow its progress in My requests.`, time:now() }]); setNotice(`${result.id} submitted successfully`); setTimeout(() => setNotice(''), 4000);
    } catch (e) { setNotice(e instanceof Error ? e.message : 'Could not submit request.'); setTimeout(() => setNotice(''), 4000); }
    finally { setBusy(false); }
  }
  function startVoice() {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) { setNotice('Voice input is supported in Chrome and Edge. You can type your request here.'); setTimeout(()=>setNotice(''),4500); return; }
    if (listening) { recognitionRef.current?.stop(); setListening(false); return; }
    const rec = new SpeechRecognition(); recognitionRef.current = rec; rec.lang = language === 'English' ? 'en-IN' : 'hi-IN'; rec.interimResults = true; rec.continuous = false;
    rec.onstart = () => setListening(true); rec.onend = () => setListening(false); rec.onerror = () => setListening(false);
    rec.onresult = (event: any) => { let value=''; for (let i=event.resultIndex;i<event.results.length;i++) value+=event.results[i][0].transcript; setInput(value); if (event.results[event.results.length-1].isFinal) { setTimeout(()=>void send(value),200); } };
    rec.start();
  }
  function speak(text: string) {
    if (!('speechSynthesis' in window)) { setNotice('Speech playback is not supported by this browser.'); setTimeout(()=>setNotice(''),3000); return; }
    window.speechSynthesis.cancel(); const utterance = new SpeechSynthesisUtterance(text); utterance.lang = language === 'English' ? 'en-IN' : 'hi-IN'; window.speechSynthesis.speak(utterance);
  }
  async function setStatus(ticket: Ticket, status: Ticket['status']) {
    try { const r = await fetch(`${API}/tickets/${ticket.id}`, { method:'PATCH', headers:{'Content-Type':'application/json'}, body:JSON.stringify({status}) }); if (!r.ok) throw new Error(); const item=await r.json(); setTickets(t=>t.map(x=>x.id===item.id?item:x)); }
    catch { setNotice('Could not update this ticket.'); setTimeout(()=>setNotice(''),3000); }
  }

  return <div className="app-shell">
    <aside className="sidebar">
      <a className="brand" href="#home" onClick={e=>{e.preventDefault();setSection('assistant')}}><span className="brand-mark"><Wrench size={19}/><i/></span><span>fixmate<span className="brand-ai">.ai</span><small>MAINTENANCE, MADE SIMPLE</small></span></a>
      <div className="workspace"><div className="workspace-avatar">A</div><div><b>Alex Morgan</b><small>Resident · Northwood</small></div><ChevronDown size={15} className="subtle"/></div>
      <div className="nav-label">WORKSPACE</div>
      <nav className="nav-list">
        <button className={section==='assistant'?'nav-item selected':'nav-item'} onClick={()=>setSection('assistant')}><span><Sparkles size={17}/></span>AI assistant</button>
        <button className={section==='requests'?'nav-item selected':'nav-item'} onClick={()=>setSection('requests')}><span><FileText size={17}/></span>My requests{active.length>0&&<em>{active.length}</em>}</button>
        <button className={section==='activity'?'nav-item selected':'nav-item'} onClick={()=>setSection('activity')}><span><Activity size={17}/></span>Recent activity</button>
      </nav>
      <div className="nav-label quick-label">QUICK ACCESS</div>
      <button className="nav-item" onClick={()=>{setSection('assistant');setMessages([{role:'assistant',text:'Hi Alex! Tell me what maintenance issue you’re experiencing. I’ll help get the details together and make sure your request reaches the right team.',time:now()}]);setDraft(null)}}><span><Plus size={17}/></span>New conversation</button>
      <div className="sidebar-bottom">
        <div className="safety-card"><div className="safety-icon"><ShieldCheck size={17}/></div><b>Your home, cared for.</b><p>Your requests go directly to your building’s maintenance team.</p><button onClick={()=>setNotice('Our support team is available Monday–Friday, 9am–6pm.')}>Get help <ArrowRight size={13}/></button></div>
        <button className="nav-item settings" onClick={()=>setNotice('Settings are coming soon.')}><span><Settings2 size={17}/></span>Settings</button>
        <div className="profile-row"><div className="avatar">AM</div><div><b>Alex Morgan</b><small>Resident account</small></div><MoreHorizontal size={19} className="subtle"/></div>
      </div>
    </aside>
    <main className="main-area">
      <header className="topbar"><div className="crumb"><span>Workspace</span><span className="slash">/</span><b>{section==='assistant'?'AI assistant':section==='requests'?'My requests':'Recent activity'}</b></div><div className="top-actions"><div className={`connection ${apiReady?'':'offline'}`}><i/>{apiReady?'All systems operational':'Connecting to service'}</div><button className="icon-btn" aria-label="Help" onClick={()=>setNotice('Need a hand? Tell the assistant what’s wrong, or call your building manager for urgent issues.')}><CircleHelp size={18}/></button><div className="mini-avatar">AM</div></div></header>
      <div className="page-content">
        {section==='assistant' ? <>
          <div className="welcome-line"><div><div className="eyebrow"><span/> YOUR PERSONAL MAINTENANCE COMPANION</div><h1>Let’s get it <span>fixed.</span></h1><p>Tell me what’s going on at home. I’ll take it from here.</p></div><div className="date-pill"><span className="date-icon"><Home size={15}/></span> Northwood Residences <ChevronDown size={14}/></div></div>
          <div className="assistant-layout">
            <section className="conversation-panel">
              <div className="panel-heading"><div className="assistant-id"><div className="bot-orb"><Bot size={19}/><span/></div><div><b>FixMate assistant</b><small><i className="online-dot"/> Here to help, anytime</small></div></div><button className="more-button" aria-label="More options"><MoreHorizontal size={19}/></button></div>
              <div className="conversation-scroll">
                <div className="day-separator"><span/> TODAY <span/></div>
                {messages.map((m,i)=><div key={i} className={`message-row ${m.role} message-enter`}>
                  {m.role==='assistant'&&<div className="message-avatar"><Sparkles size={14}/></div>}
                  <div className="message-content"><div className="bubble">{m.text}</div><div className="message-meta">{m.role==='assistant'?'FixMate': 'You'} <span>·</span> {m.time} {m.role==='user'?<CheckCheck size={13}/>:<button className="speak-btn" title="Read this reply aloud" aria-label="Read this reply aloud" onClick={()=>speak(m.text)}><Volume2 size={12}/></button>}</div></div>
                </div>)}
                {busy&&<div className="message-row assistant"><div className="message-avatar"><Sparkles size={14}/></div><div className="bubble typing"><i/><i/><i/></div></div>}
                {draft&&<div className="draft-card message-enter">
                  <div className="draft-top"><div className="draft-icon"><FileText size={16}/></div><div><b>Review your request</b><small>Check the details before we send it</small></div><span className="draft-badge">DRAFT</span></div>
                  <label>WHAT NEEDS FIXING?<textarea value={draft.issue} onChange={e=>setDraft({...draft,issue:e.target.value})} rows={2}/></label>
                  <div className="draft-fields"><label>TYPE<select value={draft.category} onChange={e=>setDraft({...draft,category:e.target.value})}>{['General maintenance','Plumbing','Electrical','Carpentry','Appliance','Other'].map(x=><option key={x}>{x}</option>)}</select></label><label>LOCATION<input placeholder="e.g. Kitchen, Room 204" value={draft.location} onChange={e=>setDraft({...draft,location:e.target.value})}/></label></div>
                  <div className="draft-fields"><label>PRIORITY<select value={draft.urgency} onChange={e=>setDraft({...draft,urgency:e.target.value as Draft['urgency']})}><option>Low</option><option>Medium</option><option>High</option></select></label><label>BEST TIME<input value={draft.preferred_time} onChange={e=>setDraft({...draft,preferred_time:e.target.value})}/></label></div>
                  <div className="draft-actions"><button className="edit-btn" onClick={()=>setDraft(null)}>Cancel</button><button className="submit-btn" disabled={busy} onClick={()=>void createTicket()}><Check size={15}/> Confirm request</button></div>
                </div>}
                <div ref={endRef}/>
              </div>
              {!draft&&<div className="conversation-footer">
                <div className="suggestions-label">A FEW THINGS I CAN HELP WITH</div><div className="suggestions"><button onClick={()=>void send('My kitchen tap is leaking and the cabinet is getting wet. Room 204.') }><Droplets size={14}/> Leaking tap</button><button onClick={()=>void send('The lights in my bedroom are flickering.') }><Flame size={14}/> Flickering lights</button><button onClick={()=>void send('My air conditioner is not cooling properly.') }><Wrench size={14}/> AC issue</button></div>
              </div>}
              <form className="composer" onSubmit={e=>{e.preventDefault();void send()}}><button type="button" className={listening?'mic-btn listening':'mic-btn'} aria-label={listening?'Stop listening':'Speak your request'} onClick={startVoice}>{listening?<AudioLines size={17}/>:<Mic size={17}/>}</button><input value={input} onChange={e=>setInput(e.target.value)} placeholder={listening?'Listening… tell me what happened':'Describe what needs fixing…'} aria-label="Describe a maintenance issue"/><div className="composer-divider"/><button type="button" className="language-btn" onClick={()=>setLanguage(language==='English'?'Hinglish':'English')}>{language}<ChevronDown size={13}/></button><button type="submit" className="send-btn" disabled={!input.trim()||busy} aria-label="Send request"><Send size={16}/></button></form>
              <div className="composer-note"><ShieldCheck size={13}/> Your details are only shared with your maintenance team.</div>
            </section>
            <aside className="right-column">
              <div className="voice-card"><div className="voice-card-top"><div><div className="eyebrow voice-eyebrow"><span/> VOICE ASSISTANT</div><h2>Talk it out.</h2><p>Sometimes it’s easier to just say it.</p></div><div className="voice-wave"><span/><span/><span/><span/><span/><span/><span/><span/><span/></div></div>
                <button className={listening?'voice-cta active':'voice-cta'} onClick={startVoice}><span className="voice-mic">{listening?<MicOff size={18}/>:<Mic size={18}/>}</span><span>{listening?'Listening now…':'Start speaking'}</span><ArrowRight size={16}/></button><div className="voice-hint"><span className="pulse-small"/> {listening?'Tap to finish':'English · Hinglish supported'}</div>
              </div>
              <div className="requests-card"><div className="card-title-row"><div><div className="eyebrow">YOUR HOME, IN GOOD HANDS</div><h3>Open requests <span>{active.length}</span></h3></div><button className="text-link" onClick={()=>setSection('requests')}>View all <ArrowRight size={14}/></button></div>
                {active.length===0?<div className="empty-requests"><div className="empty-icon"><CheckCheck size={19}/></div><b>Nothing pending right now</b><span>When you report an issue, it’ll show up here.</span></div>:<div className="ticket-list">{active.slice(0,3).map(t=><TicketRow key={t.id} ticket={t} onClick={()=>setSection('requests')}/>)}</div>}
                <div className="request-bottom"><span><ShieldCheck size={14}/> Securely shared with your team</span><button onClick={()=>setSection('requests')}>All requests <ArrowRight size={13}/></button></div>
              </div>
              <div className="tip-card"><div className="tip-illustration"><div className="tip-glow"/><Wrench size={21}/></div><div><span>QUICK TIP</span><p>For urgent water leaks or electrical hazards, please contact your building manager too.</p></div><ArrowDownLeft size={15}/></div>
            </aside>
          </div>
        </> : <>
          <div className="welcome-line"><div><div className="eyebrow"><span/> NORTHWOOD RESIDENCES</div><h1>{section==='requests'?'Your requests.':'Recent activity.'}</h1><p>{section==='requests'?'Every update, in one easy place.':'A little history of how we’ve helped.'}</p></div><button className="primary-action" onClick={()=>setSection('assistant')}><Plus size={16}/> New request</button></div>
          <section className="list-page-card"><div className="list-summary"><div><span className="summary-icon purple"><FileText size={17}/></span><div><b>{tickets.length} total requests</b><small>Submitted to your maintenance team</small></div></div><div className="status-key"><span><i className="key-open"/> Open</span><span><i className="key-progress"/> In progress</span><span><i className="key-resolved"/> Resolved</span></div></div>
            {tickets.length===0?<div className="empty-page"><div className="empty-icon big"><FileText size={23}/></div><h3>Your requests will live here.</h3><p>Tell FixMate what needs attention and we’ll help you get started.</p><button className="submit-btn" onClick={()=>setSection('assistant')}><Sparkles size={15}/> Tell FixMate</button></div>:<div className="full-ticket-list">{tickets.map(t=><TicketFull key={t.id} ticket={t} onStatus={s=>void setStatus(t,s)}/>)}</div>}
          </section>
        </>}
      </div>
    </main>
    {notice&&<div className="toast"><Check size={16}/>{notice}<button onClick={()=>setNotice('')}><X size={14}/></button></div>}
    <div className="mobile-nav"><button className={section==='assistant'?'on':''} onClick={()=>setSection('assistant')}><Sparkles size={17}/>Assistant</button><button className={section==='requests'?'on':''} onClick={()=>setSection('requests')}><FileText size={17}/>Requests</button><button className={section==='activity'?'on':''} onClick={()=>setSection('activity')}><Activity size={17}/>Activity</button></div>
  </div>;
}

function TicketRow({ticket,onClick}:{ticket:Ticket;onClick:()=>void}) { return <button className="ticket-row" onClick={onClick}><span className={`ticket-symbol ${ticket.category==='Plumbing'?'plumbing':ticket.category==='Electrical'?'electric':''}`}>{ticket.category==='Plumbing'?<Droplets size={15}/>:ticket.category==='Electrical'?<Flame size={15}/>:<Wrench size={15}/>}</span><span className="ticket-main"><b>{ticket.issue}</b><small>{ticket.id} <i/> {ticket.location||'Location not specified'}</small></span><span className={`status-chip ${ticket.status==='In Progress'?'in-progress':'open'}`}><i/>{ticket.status}</span></button> }
function TicketFull({ticket,onStatus}:{ticket:Ticket;onStatus:(s:Ticket['status'])=>void}) { return <article className="full-ticket"><div className="full-ticket-icon"><Wrench size={17}/></div><div className="full-ticket-body"><div className="full-ticket-heading"><div><span className="ticket-id">{ticket.id}</span><h3>{ticket.issue}</h3></div><span className={`status-chip ${ticket.status==='Resolved'?'resolved':ticket.status==='In Progress'?'in-progress':'open'}`}><i/>{ticket.status}</span></div><div className="ticket-details"><span><Wrench size={13}/>{ticket.category}</span><span><Home size={13}/>{ticket.location||'Location not specified'}</span><span><Clock3 size={13}/>{fmtDate(ticket.created_at)}</span><span className={`priority ${ticket.urgency.toLowerCase()}`}><Activity size={13}/>{ticket.urgency} priority</span></div><div className="ticket-update"><span className="update-line"><i/> Request received</span><span className="update-text">Preferred visit: {ticket.preferred_time}</span>{ticket.status!=='Resolved'&&<select value={ticket.status} aria-label={`Update status for ${ticket.id}`} onChange={e=>onStatus(e.target.value as Ticket['status'])}><option>Open</option><option>In Progress</option><option>Resolved</option></select>}</div></div></article> }

export default App;
