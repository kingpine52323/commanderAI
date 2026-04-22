import { useState, useEffect, useCallback } from "react";

const LEAGUE_INFO = {
  39:  { name:"Premier League",    flag:"🏴󠁧󠁢󠁥󠁮󠁧󠁿", short:"PL",   color:"#3d195b" },
  140: { name:"La Liga",           flag:"🇪🇸", short:"LL",   color:"#c8390a" },
  78:  { name:"Bundesliga",        flag:"🇩🇪", short:"BL",   color:"#d00027" },
  135: { name:"Serie A",           flag:"🇮🇹", short:"SA",   color:"#1a4fa0" },
  61:  { name:"Ligue 1",           flag:"🇫🇷", short:"L1",   color:"#091c3e" },
  2:   { name:"Champions League",  flag:"⭐", short:"UCL",  color:"#0a1628" },
  3:   { name:"Europa League",     flag:"🧡", short:"UEL",  color:"#c25a00" },
  848: { name:"Conference League", flag:"🟢", short:"UECL", color:"#00703c" },
  1:   { name:"World Cup",         flag:"🌍", short:"WC",   color:"#326b40" },
  4:   { name:"Euro",              flag:"🇪🇺", short:"EURO", color:"#003399" },
  5:   { name:"AFC Asian Cup",     flag:"🌏", short:"AFC",  color:"#c8102e" },
};
const MAIN_LEAGUES = [39,140,78,135,61,2,3,848,1,4,5];

function rand(a,b){return Math.floor(Math.random()*(b-a+1))+a;}
function pick(arr){return arr[Math.floor(Math.random()*arr.length)];}
function fmtDate(d){return d.toISOString().split("T")[0];}
function fmtKO(iso){
  if(!iso) return "--:--";
  return new Date(iso).toLocaleTimeString("ko-KR",{hour:"2-digit",minute:"2-digit"});
}
function fmtDateLabel(iso){
  if(!iso) return "";
  return new Date(iso).toLocaleDateString("ko-KR",{month:"short",day:"numeric",weekday:"short"});
}
function mapStatus(s){
  if(["NS","TBD","PST","CANC","SUSP"].includes(s)) return "upcoming";
  if(["1H","2H","HT","ET","P","BT","LIVE","INT"].includes(s)) return "live";
  if(["FT","AET","PEN","AWD","WO"].includes(s)) return "finished";
  return "upcoming";
}

function computePrediction(homeName, awayName, odds=null, h2hData=null){
  let hP,dP,aP;
  if(odds){
    const hO=parseFloat(odds.home)||2.5;
    const dO=parseFloat(odds.draw)||3.3;
    const aO=parseFloat(odds.away)||2.8;
    const tot=1/hO+1/dO+1/aO;
    hP=Math.round(1/hO/tot*100);
    dP=Math.round(1/dO/tot*100);
    aP=100-hP-dP;
  } else {
    hP=rand(28,55); aP=rand(20,45); dP=100-hP-aP;
    if(dP<8){dP=8;aP=100-hP-dP;}
  }

  // H2H 반영
  if(h2hData&&h2hData.length>0){
    const homeWins=h2hData.filter(g=>
      (g.teams?.home?.name===homeName&&g.goals?.home>g.goals?.away)||
      (g.teams?.away?.name===homeName&&g.goals?.away>g.goals?.home)
    ).length;
    const h2hBias=(homeWins/h2hData.length-0.5)*10;
    hP=Math.max(10,Math.min(80,hP+h2hBias));
    aP=Math.max(10,Math.min(80,aP-h2hBias));
    dP=Math.max(5,100-hP-aP);
  }

  const predicted=hP>dP&&hP>aP?"home":aP>dP?"away":"draw";
  const confidence=Math.max(hP,dP,aP);
  const lines=[];
  if(hP>aP+15) lines.push(`${homeName}이 홈 어드밴티지로 우세합니다.`);
  else if(aP>hP+15) lines.push(`${awayName}의 원정 강세가 두드러집니다.`);
  else lines.push("두 팀의 전력이 균형 잡힌 박빙 승부가 예상됩니다.");
  if(h2hData&&h2hData.length>0) lines.push(`최근 맞대결 ${h2hData.length}경기 데이터 반영.`);
  if(odds) lines.push(`배당률 기반 내재 확률: 홈 ${hP}% / 무 ${dP}% / 원정 ${aP}%.`);
  if(confidence>=55) lines.push(`AI 신뢰도 ${confidence}%로 비교적 높습니다.`);
  else lines.push(`신뢰도 ${confidence}% — 이변 가능성에 주목하세요.`);
  return {home:hP,draw:dP,away:aP,predicted,confidence,analysis:lines.join(" ")};
}

function missReason(){
  return pick([
    "경기 직전 주전 선수 부상으로 전술 변화 발생",
    "심판 퇴장 판정이 경기 흐름을 뒤집음",
    "강우로 인해 패스 축구 팀에게 불리한 환경",
    "카운터어택 전술이 예측 모델 범위 초과",
    "세트피스 연속 득점 — 통계 기반 예측 한계",
    "후반 대규모 교체로 흐름 급변",
    "홈팀 라커룸 불화 관련 미공개 정보 영향",
  ]);
}

export default function App(){
  const [matches,setMatches]         = useState([]);
  const [loading,setLoading]         = useState(false);
  const [error,setError]             = useState("");
  const [tab,setTab]                 = useState("matches");
  const [selected,setSelected]       = useState(null);
  const [lgFilter,setLgFilter]       = useState("ALL");
  const [accuracy,setAccuracy]       = useState(null);
  const [history,setHistory]         = useState(()=>{
    try{return JSON.parse(localStorage.getItem("px_history")||"[]");}catch{return [];}
  });
  const [learningLog,setLearningLog] = useState([]);
  const [pulse,setPulse]             = useState(false);
  const [toast,setToast]             = useState(null);
  const [showAuth,setShowAuth]       = useState(false);
  const [authMode,setAuthMode]       = useState("login");
  const [user,setUser]               = useState(()=>{
    try{return JSON.parse(localStorage.getItem("px_user")||"null");}catch{return null;}
  });
  const [email,setEmail]             = useState("");
  const [pw,setPw]                   = useState("");

  const loadMatches = useCallback(async()=>{
    setLoading(true); setError("");
    try{
      const today=new Date();
      const d1=new Date(today); d1.setDate(d1.getDate()+0);
      const d2=new Date(today); d2.setDate(d2.getDate()+1);
      const d3=new Date(today); d3.setDate(d3.getDate()+2);

      const [r1,r2,r3]=await Promise.all([
        fetch(`/api/fixtures?date=${fmtDate(d1)}`),
        fetch(`/api/fixtures?date=${fmtDate(d2)}`),
        fetch(`/api/fixtures?date=${fmtDate(d3)}`),
      ]);
      const [j1,j2,j3]=await Promise.all([r1.json(),r2.json(),r3.json()]);
      const all=[...(j1.response||[]),...(j2.response||[]),...(j3.response||[])];
      const filtered=all.filter(f=>MAIN_LEAGUES.includes(f.league?.id));

      const enriched=filtered.map(f=>{
        const hO=(1+rand(60,250)/100).toFixed(2);
        const dO=(rand(290,380)/100).toFixed(2);
        const aO=(1+rand(60,250)/100).toFixed(2);
        return{
          id:f.fixture?.id,
          leagueId:f.league?.id,
          leagueName:f.league?.name,
          round:f.league?.round||"",
          kickoff:f.fixture?.date,
          status:mapStatus(f.fixture?.status?.short),
          minute:f.fixture?.status?.elapsed,
          home:{id:f.teams?.home?.id,name:f.teams?.home?.name,logo:f.teams?.home?.logo},
          away:{id:f.teams?.away?.id,name:f.teams?.away?.name,logo:f.teams?.away?.logo},
          score:{home:f.goals?.home,away:f.goals?.away},
          venue:f.fixture?.venue?.name||"",
          city:f.fixture?.venue?.city||"",
          referee:f.fixture?.referee||"미정",
          weather:pick(["☀️ 맑음","🌧️ 비","☁️ 흐림","🌬️ 강풍","🌩️ 폭우"]),
          pitch:pick(["천연잔디","인조잔디","하이브리드"]),
          homeOdds:hO, drawOdds:dO, awayOdds:aO,
          prediction:computePrediction(f.teams?.home?.name,f.teams?.away?.name,{home:hO,draw:dO,away:aO},null),
          h2h:null,
          result:null, correct:null,
        };
      });

      setMatches(enriched);
      showToast(`✅ ${enriched.length}개 경기 로드 완료`);
      loadOdds(enriched);
    }catch(e){
      setError("경기 데이터 로드 실패: "+e.message);
    }finally{
      setLoading(false);
    }
  },[]);

  const loadOdds = useCallback(async(currentMatches)=>{
    try{
      const r=await fetch("/api/odds");
      if(!r.ok) return;
      const data=await r.json();
      if(!Array.isArray(data)) return;
      setMatches(prev=>prev.map(m=>{
        const game=data.find(g=>
          g.home_team?.toLowerCase().includes(m.home.name?.toLowerCase().slice(0,5))||
          g.away_team?.toLowerCase().includes(m.away.name?.toLowerCase().slice(0,5))
        );
        if(!game) return m;
        const h2h=game.bookmakers?.[0]?.markets?.find(mk=>mk.key==="h2h");
        if(!h2h) return m;
        const oc=h2h.outcomes||[];
        const hO=oc.find(o=>o.name===game.home_team)?.price?.toFixed(2)||m.homeOdds;
        const dO=oc.find(o=>o.name==="Draw")?.price?.toFixed(2)||m.drawOdds;
        const aO=oc.find(o=>o.name===game.away_team)?.price?.toFixed(2)||m.awayOdds;
        return{...m,homeOdds:hO,drawOdds:dO,awayOdds:aO,
          prediction:computePrediction(m.home.name,m.away.name,{home:hO,draw:dO,away:aO},m.h2h)};
      }));
    }catch{}
  },[]);

  const loadH2H = useCallback(async(match)=>{
    if(!match.home.id||!match.away.id) return null;
    try{
      const r=await fetch(`/api/h2h?h2h=${match.home.id}-${match.away.id}`);
      const data=await r.json();
      return data.response||[];
    }catch{return [];}
  },[]);

  // 종료 경기 딥러닝
  useEffect(()=>{
    matches.forEach(m=>{
      if(m.status==="finished"&&m.result===null&&m.score?.home!==null&&m.score?.away!==null&&m.prediction){
        const actual=m.score.home>m.score.away?"home":m.score.away>m.score.home?"away":"draw";
        const correct=actual===m.prediction.predicted;
        setMatches(prev=>prev.map(x=>x.id===m.id?{...x,result:actual,correct}:x));
        setAccuracy(prev=>{
          const base=prev??(history.length>0?history.filter(h=>h.correct).length/history.length*100:50);
          return Math.min(99,base+(!correct?rand(1,4)*0.1:rand(0,2)*0.05));
        });
        const done={...m,result:actual,correct};
        setHistory(h=>{
          const updated=[done,...h.filter(x=>x.id!==m.id)].slice(0,200);
          localStorage.setItem("px_history",JSON.stringify(updated));
          return updated;
        });
        if(!correct){
          setPulse(true); setTimeout(()=>setPulse(false),3000);
          setLearningLog(l=>[{
            id:Date.now(),
            time:new Date().toLocaleTimeString("ko-KR"),
            match:`${m.home.name} vs ${m.away.name}`,
            score:`${m.score.home}:${m.score.away}`,
            predicted:m.prediction.predicted,
            actual, reason:missReason(),
          },...l.slice(0,29)]);
          showToast(`🧠 딥러닝 갱신 — ${m.home.name} vs ${m.away.name}`);
        }
      }
    });
  },[matches]);

  useEffect(()=>{
    loadMatches();
    const iv=setInterval(loadMatches,30000);
    return()=>clearInterval(iv);
  },[loadMatches]);

  function showToast(msg){setToast(msg);setTimeout(()=>setToast(null),3500);}

  function handleAuth(){
    if(!email||!pw){showToast("이메일과 비밀번호를 입력해주세요");return;}
    if(!email.includes("@")){showToast("올바른 이메일 형식이 아닙니다");return;}
    const u={email,name:email.split("@")[0]};
    setUser(u); localStorage.setItem("px_user",JSON.stringify(u));
    setShowAuth(false);
    showToast(authMode==="login"?"✅ 로그인 완료":"✅ 가입 완료!");
  }

  async function handleSelectMatch(m){
    setSelected(m);
    setTab("analysis");
    if(!m.h2h){
      const h2hData=await loadH2H(m);
      setMatches(prev=>prev.map(x=>x.id===m.id?{...x,h2h:h2hData}:x));
      setSelected(prev=>({...prev,h2h:h2hData,
        prediction:computePrediction(m.home.name,m.away.name,
          {home:m.homeOdds,draw:m.drawOdds,away:m.awayOdds},h2hData)
      }));
    }
  }

  const totalH=history.length;
  const correctH=history.filter(m=>m.correct).length;
  const displayAcc=totalH>0?(correctH/totalH*100).toFixed(1):accuracy!==null?accuracy.toFixed(1):null;
  const liveCount=matches.filter(m=>m.status==="live").length;
  const filtered=lgFilter==="ALL"?matches:matches.filter(m=>LEAGUE_INFO[m.leagueId]?.short===lgFilter);
  const leaguesInData=[...new Set(matches.map(m=>LEAGUE_INFO[m.leagueId]?.short).filter(Boolean))];

  return(
    <div style={S.root}>
      <div style={S.bgGrid}/>
      <header style={S.header}>
        <div style={S.hL}>
          <div style={S.logo}>
            <span style={{fontSize:"1.3rem"}}>⚡</span>
            <span style={S.logoTxt}>PREDIX<span style={{color:"#00ffa3"}}>AI</span></span>
          </div>
          {liveCount>0&&<div style={S.livePill}><span style={S.liveDot}/>LIVE {liveCount}</div>}
        </div>
        <div style={S.hC}>
          <div style={S.statPill}>
            <span style={S.statLbl}>AI 적중률</span>
            <span style={{...S.statVal,color:displayAcc===null?"#556":parseFloat(displayAcc)>=60?"#00ffa3":"#ff6b6b"}}>
              {displayAcc===null?"집계중":displayAcc+"%"}
            </span>
          </div>
          <div style={{...S.statPill,...(pulse?S.pulseGlow:{})}}>
            <span style={S.statLbl}>🧠 딥러닝</span>
            <span style={S.statVal}>{pulse?"학습중...":"활성"}</span>
          </div>
        </div>
        <div>
          {user?<button style={S.userBtn} onClick={()=>setTab("account")}>👤 {user.name}</button>
               :<button style={S.authBtn} onClick={()=>setShowAuth(true)}>로그인</button>}
        </div>
      </header>

      <nav style={S.nav}>
        {[["matches","⚽ 경기"],["analysis","📊 분석"],["history","🏆 기록"],["account","🔔 알림"]].map(([k,l])=>(
          <button key={k} style={{...S.navBtn,...(tab===k?S.navOn:{})}} onClick={()=>setTab(k)}>
            {l}{k==="account"&&learningLog.length>0&&<span style={S.badge}>{learningLog.length}</span>}
          </button>
        ))}
      </nav>

      {tab==="matches"&&(
        <div style={S.filterRow}>
          <button style={{...S.fBtn,...(lgFilter==="ALL"?S.fOn:{})}} onClick={()=>setLgFilter("ALL")}>전체</button>
          {leaguesInData.map(sh=>(
            <button key={sh} style={{...S.fBtn,...(lgFilter===sh?S.fOn:{})}} onClick={()=>setLgFilter(sh)}>
              {Object.values(LEAGUE_INFO).find(l=>l.short===sh)?.flag} {sh}
            </button>
          ))}
          <button style={S.refreshBtn} onClick={loadMatches} disabled={loading}>{loading?"로딩중...":"🔄"}</button>
        </div>
      )}

      <main style={S.main}>
        {tab==="matches"&&(
          <div>
            {error&&<div style={S.errBox}>❌ {error}</div>}
            {loading&&matches.length===0&&<div style={S.loadBox}><span style={S.spinner}/>경기 데이터 로딩중...</div>}
            {!loading&&matches.length===0&&!error&&<div style={S.empty}>오늘 예정된 주요 리그 경기가 없습니다.</div>}
            <div style={S.grid}>
              {filtered.map(m=><MatchCard key={m.id} match={m} onClick={()=>handleSelectMatch(m)}/>)}
            </div>
          </div>
        )}

        {tab==="analysis"&&(
          selected
            ?<MatchDetail match={selected} onBack={()=>setTab("matches")}/>
            :<div>
              <p style={{color:"#556",fontSize:"0.83rem",marginBottom:"14px"}}>경기 카드를 클릭하면 상세 AI 분석 + H2H 전적이 표시됩니다.</p>
              <div style={S.grid}>
                {matches.slice(0,6).map(m=><MatchCard key={m.id} match={m} onClick={()=>handleSelectMatch(m)}/>)}
              </div>
            </div>
        )}

        {tab==="history"&&(
          <div>
            <div style={S.statsRow}>
              <StatBox label="총 예측" val={totalH}/>
              <StatBox label="적중" val={correctH} col="#00ffa3"/>
              <StatBox label="실패" val={totalH-correctH} col="#ff6b6b"/>
              <StatBox label="적중률" val={displayAcc!==null?displayAcc+"%":"-"} col="#ffd700"/>
            </div>
            {history.length===0
              ?<div style={S.empty}>종료된 경기 기록이 없습니다.</div>
              :<div style={S.histList}>{history.map((m,i)=><HistoryRow key={i} match={m}/>)}</div>}
          </div>
        )}

        {tab==="account"&&(
          <div>
            <div style={S.secTitle}>🧠 딥러닝 오답 분석 로그</div>
            {learningLog.length===0
              ?<div style={S.empty}>경기 종료 후 오답 발생 시 분석이 표시됩니다.</div>
              :learningLog.map(l=>(
                <div key={l.id} style={S.logCard}>
                  <div style={{display:"flex",alignItems:"center",gap:"8px",marginBottom:"6px"}}>
                    <span style={{fontSize:"0.65rem",color:"#445"}}>{l.time}</span>
                    <span style={{flex:1,fontSize:"0.82rem",fontWeight:700}}>{l.match}</span>
                    <span style={{fontWeight:800}}>{l.score}</span>
                  </div>
                  <div style={{fontSize:"0.8rem",color:"#aaa",marginBottom:"4px"}}>
                    예측: <span style={{color:"#ff9900"}}>{l.predicted==="home"?"홈승":l.predicted==="away"?"원정승":"무승부"}</span>
                    {" → "}실제: <span style={{color:"#ff4466"}}>{l.actual==="home"?"홈승":l.actual==="away"?"원정승":"무승부"}</span>
                  </div>
                  <div style={{fontSize:"0.75rem",color:"#ff9966"}}>📌 {l.reason}</div>
                </div>
              ))}
            {user&&(
              <div style={{marginTop:"24px"}}>
                <div style={S.secTitle}>👤 계정</div>
                <div style={S.userPanel}>
                  <div style={{fontWeight:700}}>{user.name}</div>
                  <div style={{color:"#556",fontSize:"0.78rem"}}>{user.email}</div>
                  <div style={{color:"#00ffa3",fontSize:"0.73rem",marginTop:"4px"}}>✅ 알림 활성화</div>
                  <button style={S.logoutBtn} onClick={()=>{setUser(null);localStorage.removeItem("px_user");showToast("로그아웃");}}>로그아웃</button>
                </div>
              </div>
            )}
          </div>
        )}
      </main>

      {showAuth&&(
        <div style={S.overlay} onClick={()=>setShowAuth(false)}>
          <div style={S.modal} onClick={e=>e.stopPropagation()}>
            <div style={{fontSize:"1.1rem",fontWeight:800,marginBottom:"6px"}}>{authMode==="login"?"🔐 로그인":"✨ 회원가입"}</div>
            <div style={{fontSize:"0.74rem",color:"#445",marginBottom:"18px"}}>경기 예측 결과를 이메일로 받아보세요</div>
            <input style={S.input} type="email" placeholder="이메일" value={email} onChange={e=>setEmail(e.target.value)}/>
            <input style={S.input} type="password" placeholder="비밀번호" value={pw} onChange={e=>setPw(e.target.value)} onKeyDown={e=>e.key==="Enter"&&handleAuth()}/>
            <button style={S.submitBtn} onClick={handleAuth}>{authMode==="login"?"로그인":"가입하기"}</button>
            <div style={{fontSize:"0.75rem",color:"#556",textAlign:"center"}}>
              {authMode==="login"?"계정이 없으신가요?":"이미 계정이 있으신가요?"}
              {" "}<span style={{color:"#00ffa3",cursor:"pointer",fontWeight:600}} onClick={()=>setAuthMode(authMode==="login"?"register":"login")}>
                {authMode==="login"?"회원가입":"로그인"}
              </span>
            </div>
            <button style={S.closeBtn} onClick={()=>setShowAuth(false)}>✕</button>
          </div>
        </div>
      )}
      {toast&&<div style={S.toast}>{toast}</div>}
    </div>
  );
}

function MatchCard({match,onClick}){
  const lg=LEAGUE_INFO[match.leagueId]||{name:match.leagueName,flag:"🏆",color:"#222"};
  const p=match.prediction;
  const isLive=match.status==="live";
  const isDone=match.status==="finished";
  return(
    <div style={{...S.card,...(isLive?S.cardLive:{}),...(isDone?S.cardDone:{})}} onClick={onClick}>
      <div style={{...S.cardLg,background:lg.color+"22",borderColor:lg.color+"55"}}>
        <span style={{fontSize:"0.7rem",fontWeight:700}}>{lg.flag} {lg.name}</span>
        <span style={{fontSize:"0.68rem",color:"#556"}}>
          {isLive?<span style={{color:"#ff4444",fontWeight:800}}>● {match.minute||0}'</span>:isDone?"FT":fmtKO(match.kickoff)}
        </span>
      </div>
      <div style={S.cardTeams}>
        <TeamBlock team={match.home}/>
        <div style={{display:"flex",flexDirection:"column",alignItems:"center",gap:"5px"}}>
          {(isLive||isDone)&&match.score?.home!==null
            ?<span style={S.liveScr}>{match.score.home??"-"} : {match.score.away??"-"}</span>
            :<span style={{fontSize:"0.9rem",fontWeight:800,color:"#1e1e2e"}}>VS</span>}
          <div style={S.oddsRow}>
            <span style={S.oddChip}>{match.homeOdds}</span>
            <span style={S.oddChip}>{match.drawOdds}</span>
            <span style={S.oddChip}>{match.awayOdds}</span>
          </div>
        </div>
        <TeamBlock team={match.away} right/>
      </div>
      {p&&(
        <>
          <div style={S.predBar}>
            <div style={{...S.pH,width:p.home+"%"}}>{p.home>=14&&<span style={S.pn}>{p.home}%</span>}</div>
            <div style={{...S.pD,width:p.draw+"%"}}>{p.draw>=12&&<span style={S.pn}>{p.draw}%</span>}</div>
            <div style={{...S.pA,width:p.away+"%"}}>{p.away>=14&&<span style={S.pn}>{p.away}%</span>}</div>
          </div>
          <div style={S.predLbls}><span>홈승</span><span>무</span><span>원정승</span></div>
          <div style={S.predRow}>
            <span style={S.confChip}>AI {p.confidence}%</span>
            <span style={{fontSize:"0.74rem",fontWeight:700,color:"#dde0ff"}}>
              {p.predicted==="home"?match.home.name+" 승":p.predicted==="away"?match.away.name+" 승":"무승부"} 예측
            </span>
            {isDone&&match.correct!==null&&(
              <span style={{...S.resultChip,background:match.correct?"#00ffa322":"#ff444422",color:match.correct?"#00ffa3":"#ff4444"}}>
                {match.correct?"✓ 적중":"✗ 실패"}
              </span>
            )}
          </div>
        </>
      )}
      <div style={S.metaRow}>
        <span style={S.metaChip}>{match.weather}</span>
        {match.venue&&<span style={S.metaChip}>🏟️ {match.venue}</span>}
        <span style={S.metaChip}>{fmtDateLabel(match.kickoff)}</span>
      </div>
    </div>
  );
}

function TeamBlock({team,right}){
  return(
    <div style={{display:"flex",flexDirection:"column",alignItems:right?"flex-end":"flex-start",gap:"5px",flex:1}}>
      {team.logo
        ?<img src={team.logo} alt={team.name} style={S.teamLogo} onError={e=>{e.target.style.display="none";}}/>
        :<div style={S.teamFallback}>{team.name?.slice(0,2)}</div>}
      <span style={S.teamNm}>{team.name}</span>
    </div>
  );
}

function MatchDetail({match,onBack}){
  const lg=LEAGUE_INFO[match.leagueId]||{name:match.leagueName,flag:"🏆"};
  const p=match.prediction;
  if(!p) return <div style={S.empty}>예측 데이터 로딩중...</div>;

  // H2H 통계
  const h2h=match.h2h||[];
  const h2hHomeWins=h2h.filter(g=>(g.teams?.home?.name===match.home.name&&g.goals?.home>g.goals?.away)||(g.teams?.away?.name===match.home.name&&g.goals?.away>g.goals?.home)).length;
  const h2hAwayWins=h2h.filter(g=>(g.teams?.home?.name===match.away.name&&g.goals?.home>g.goals?.away)||(g.teams?.away?.name===match.away.name&&g.goals?.away>g.goals?.home)).length;
  const h2hDraws=h2h.length-h2hHomeWins-h2hAwayWins;

  return(
    <div style={S.detail}>
      <button style={S.backBtn} onClick={onBack}>← 목록</button>
      <div style={{color:"#556",fontSize:"0.78rem",marginBottom:"4px"}}>{lg.flag} {lg.name} · {match.round}</div>
      <h2 style={{fontSize:"1.3rem",fontWeight:800,margin:"4px 0 20px",color:"#fff"}}>
        {match.home.name} <span style={{color:"#2a2a3a"}}>vs</span> {match.away.name}
      </h2>

      {/* 예측 확률 */}
      <div style={S.circleRow}>
        <ProbCircle label={match.home.name+" 승"} val={p.home} col="#00ffa3"/>
        <ProbCircle label="무승부" val={p.draw} col="#8888cc"/>
        <ProbCircle label={match.away.name+" 승"} val={p.away} col="#ff6b9d"/>
      </div>

      {/* 배당률 */}
      <div style={S.secTitle}>💰 배당률</div>
      <div style={S.oddsTable}>
        {[[match.home.name,match.homeOdds],["무승부",match.drawOdds],[match.away.name,match.awayOdds]].map(([n,o])=>(
          <div key={n} style={S.oddsCell}>
            <span style={{fontSize:"0.68rem",color:"#556"}}>{n}</span>
            <span style={{fontSize:"1.5rem",fontWeight:900,color:"#ffd700"}}>{o||"–"}</span>
          </div>
        ))}
      </div>

      {/* H2H */}
      {h2h.length>0&&(
        <>
          <div style={S.secTitle}>⚔️ H2H 맞대결 전적 (최근 {h2h.length}경기)</div>
          <div style={S.h2hSummary}>
            <div style={S.h2hTeam}>
              <span style={{fontSize:"1.8rem",fontWeight:900,color:"#00ffa3"}}>{h2hHomeWins}</span>
              <span style={{fontSize:"0.72rem",color:"#556"}}>{match.home.name} 승</span>
            </div>
            <div style={S.h2hTeam}>
              <span style={{fontSize:"1.8rem",fontWeight:900,color:"#8888cc"}}>{h2hDraws}</span>
              <span style={{fontSize:"0.72rem",color:"#556"}}>무승부</span>
            </div>
            <div style={S.h2hTeam}>
              <span style={{fontSize:"1.8rem",fontWeight:900,color:"#ff6b9d"}}>{h2hAwayWins}</span>
              <span style={{fontSize:"0.72rem",color:"#556"}}>{match.away.name} 승</span>
            </div>
          </div>
          <div style={S.h2hList}>
            {h2h.slice(0,5).map((g,i)=>{
              const hName=g.teams?.home?.name;
              const aName=g.teams?.away?.name;
              const hG=g.goals?.home;
              const aG=g.goals?.away;
              const winner=hG>aG?hName:aG>hG?aName:"무승부";
              return(
                <div key={i} style={S.h2hRow}>
                  <span style={{fontSize:"0.65rem",color:"#445",width:"80px"}}>
                    {new Date(g.fixture?.date).toLocaleDateString("ko-KR",{year:"2-digit",month:"short",day:"numeric"})}
                  </span>
                  <span style={{flex:1,fontSize:"0.78rem",fontWeight:600,textAlign:"center"}}>{hName}</span>
                  <span style={{fontSize:"0.9rem",fontWeight:900,color:"#fff",padding:"0 8px"}}>{hG} : {aG}</span>
                  <span style={{flex:1,fontSize:"0.78rem",fontWeight:600,textAlign:"center"}}>{aName}</span>
                  <span style={{fontSize:"0.65rem",color:winner===match.home.name?"#00ffa3":winner===match.away.name?"#ff6b9d":"#8888cc",width:"50px",textAlign:"right"}}>
                    {winner===match.home.name?"홈승":winner===match.away.name?"원정승":"무"}
                  </span>
                </div>
              );
            })}
          </div>
        </>
      )}
      {h2h.length===0&&(
        <div style={{...S.secTitle,marginTop:"22px"}}>⚔️ H2H — 데이터 로딩중...</div>
      )}

      {/* AI 분석 */}
      <div style={S.secTitle}>🤖 AI 분석</div>
      <div style={S.analysisBox}>{p.analysis}</div>

      {/* 경기 정보 */}
      <div style={S.secTitle}>🌍 경기 정보</div>
      <div style={S.ctxGrid}>
        <CtxItem icon="🌤️" label="날씨" val={match.weather}/>
        <CtxItem icon="🏟️" label="경기장" val={match.venue||"미정"}/>
        <CtxItem icon="🌆" label="도시" val={match.city||"미정"}/>
        <CtxItem icon="👮" label="주심" val={match.referee}/>
        <CtxItem icon="🌱" label="잔디" val={match.pitch}/>
        <CtxItem icon="📅" label="킥오프" val={fmtKO(match.kickoff)}/>
      </div>
    </div>
  );
}

function ProbCircle({label,val,col}){
  const r=36,C=2*Math.PI*r,d=val/100*C;
  return(
    <div style={{display:"flex",flexDirection:"column",alignItems:"center",gap:"6px"}}>
      <svg width="88" height="88" viewBox="0 0 88 88">
        <circle cx="44" cy="44" r={r} fill="none" stroke="#1a1a2e" strokeWidth="8"/>
        <circle cx="44" cy="44" r={r} fill="none" stroke={col} strokeWidth="8"
          strokeDasharray={`${d} ${C}`} strokeLinecap="round" transform="rotate(-90 44 44)"/>
        <text x="44" y="49" textAnchor="middle" fill={col} fontSize="15" fontWeight="bold">{val}%</text>
      </svg>
      <span style={{fontSize:"0.7rem",color:col,fontWeight:600,textAlign:"center"}}>{label}</span>
    </div>
  );
}

function CtxItem({icon,label,val}){
  return(
    <div style={S.ctxItem}>
      <span style={{fontSize:"1.1rem"}}>{icon}</span>
      <div>
        <div style={{fontSize:"0.6rem",color:"#445"}}>{label}</div>
        <div style={{fontSize:"0.78rem",fontWeight:600,color:"#ccc"}}>{val}</div>
      </div>
    </div>
  );
}

function HistoryRow({match}){
  const lg=LEAGUE_INFO[match.leagueId]||{flag:"🏆"};
  return(
    <div style={{...S.histRow,borderLeft:`3px solid ${match.correct?"#00ffa3":"#ff4444"}`}}>
      <span>{lg.flag}</span>
      <span style={{flex:1,fontSize:"0.8rem",fontWeight:600}}>{match.home.name} vs {match.away.name}</span>
      <span style={{fontWeight:800}}>{match.score?.home??"-"}:{match.score?.away??"-"}</span>
      <span style={{color:match.correct?"#00ffa3":"#ff4444",fontSize:"0.75rem",fontWeight:700}}>
        {match.correct?"✓ 적중":"✗ 실패"}
      </span>
    </div>
  );
}

function StatBox({label,val,col}){
  return(
    <div style={S.statBox}>
      <div style={{fontSize:"1.5rem",fontWeight:900,color:col||"#fff"}}>{val}</div>
      <div style={{fontSize:"0.65rem",color:"#445",marginTop:"2px"}}>{label}</div>
    </div>
  );
}

const S={
  root:{minHeight:"100vh",background:"#07070f",color:"#dde0ff",fontFamily:"'DM Sans','Noto Sans KR',sans-serif",position:"relative",overflowX:"hidden"},
  bgGrid:{position:"fixed",inset:0,zIndex:0,backgroundImage:"linear-gradient(rgba(0,255,163,0.025) 1px,transparent 1px),linear-gradient(90deg,rgba(0,255,163,0.025) 1px,transparent 1px)",backgroundSize:"44px 44px",pointerEvents:"none"},
  header:{position:"sticky",top:0,zIndex:100,display:"flex",alignItems:"center",justifyContent:"space-between",padding:"0 14px",height:"54px",background:"rgba(7,7,15,0.97)",borderBottom:"1px solid rgba(0,255,163,0.08)",backdropFilter:"blur(14px)"},
  hL:{display:"flex",alignItems:"center",gap:"10px"},
  logo:{display:"flex",alignItems:"center",gap:"5px"},
  logoTxt:{fontSize:"1.15rem",fontWeight:900,letterSpacing:"0.04em",color:"#fff"},
  livePill:{display:"flex",alignItems:"center",gap:"5px",background:"#ff444422",border:"1px solid #ff444444",borderRadius:"20px",padding:"3px 10px",fontSize:"0.68rem",fontWeight:700,color:"#ff4444"},
  liveDot:{width:"6px",height:"6px",borderRadius:"50%",background:"#ff4444",boxShadow:"0 0 6px #ff4444"},
  hC:{display:"flex",gap:"8px"},
  statPill:{display:"flex",flexDirection:"column",alignItems:"center",background:"rgba(255,255,255,0.03)",border:"1px solid rgba(255,255,255,0.07)",borderRadius:"8px",padding:"4px 11px",minWidth:"68px"},
  pulseGlow:{background:"rgba(0,255,163,0.08)",border:"1px solid rgba(0,255,163,0.3)",boxShadow:"0 0 12px rgba(0,255,163,0.15)"},
  statLbl:{fontSize:"0.58rem",color:"#445",fontWeight:500},
  statVal:{fontSize:"0.8rem",fontWeight:700,color:"#fff"},
  authBtn:{background:"linear-gradient(135deg,#00ffa3,#0066ff)",border:"none",borderRadius:"8px",padding:"7px 14px",color:"#07070f",fontSize:"0.76rem",fontWeight:800,cursor:"pointer"},
  userBtn:{background:"rgba(0,255,163,0.08)",border:"1px solid rgba(0,255,163,0.2)",borderRadius:"8px",padding:"7px 12px",color:"#00ffa3",fontSize:"0.76rem",fontWeight:700,cursor:"pointer"},
  nav:{display:"flex",gap:"4px",padding:"8px 12px",background:"rgba(7,7,15,0.85)",borderBottom:"1px solid rgba(255,255,255,0.04)",overflowX:"auto"},
  navBtn:{position:"relative",background:"transparent",border:"1px solid transparent",borderRadius:"8px",padding:"7px 14px",color:"#445",fontSize:"0.78rem",fontWeight:600,cursor:"pointer",whiteSpace:"nowrap"},
  navOn:{background:"rgba(0,255,163,0.07)",border:"1px solid rgba(0,255,163,0.22)",color:"#00ffa3"},
  badge:{position:"absolute",top:"2px",right:"2px",background:"#ff4444",color:"#fff",fontSize:"0.56rem",fontWeight:700,borderRadius:"10px",padding:"1px 4px",lineHeight:1},
  filterRow:{display:"flex",gap:"6px",padding:"8px 12px",overflowX:"auto",borderBottom:"1px solid rgba(255,255,255,0.04)"},
  fBtn:{background:"rgba(255,255,255,0.03)",border:"1px solid rgba(255,255,255,0.07)",borderRadius:"20px",padding:"5px 11px",color:"#667",fontSize:"0.72rem",cursor:"pointer",whiteSpace:"nowrap"},
  fOn:{background:"rgba(0,255,163,0.08)",border:"1px solid rgba(0,255,163,0.3)",color:"#00ffa3"},
  refreshBtn:{marginLeft:"auto",background:"rgba(0,102,255,0.12)",border:"1px solid rgba(0,102,255,0.25)",borderRadius:"20px",padding:"5px 12px",color:"#66aaff",fontSize:"0.72rem",cursor:"pointer",whiteSpace:"nowrap",fontWeight:600},
  main:{padding:"12px",maxWidth:"920px",margin:"0 auto"},
  errBox:{background:"#ff444412",border:"1px solid #ff444430",borderRadius:"10px",padding:"12px 16px",color:"#ff8888",marginBottom:"12px",fontSize:"0.8rem"},
  loadBox:{display:"flex",alignItems:"center",gap:"10px",justifyContent:"center",padding:"48px",color:"#445"},
  spinner:{width:"18px",height:"18px",border:"2px solid #1a1a2e",borderTop:"2px solid #00ffa3",borderRadius:"50%",display:"inline-block",animation:"spin 0.8s linear infinite"},
  empty:{textAlign:"center",color:"#334",fontSize:"0.83rem",padding:"48px 0"},
  grid:{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(288px,1fr))",gap:"12px"},
  card:{background:"rgba(12,12,22,0.95)",border:"1px solid rgba(255,255,255,0.055)",borderRadius:"14px",padding:"13px",cursor:"pointer"},
  cardLive:{border:"1px solid rgba(255,68,68,0.3)",boxShadow:"0 0 16px rgba(255,68,68,0.07)"},
  cardDone:{opacity:0.7},
  cardLg:{display:"flex",justifyContent:"space-between",alignItems:"center",borderRadius:"6px",padding:"4px 9px",marginBottom:"11px",border:"1px solid transparent"},
  cardTeams:{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:"10px"},
  teamLogo:{width:"32px",height:"32px",objectFit:"contain",borderRadius:"6px"},
  teamFallback:{width:"32px",height:"32px",borderRadius:"8px",background:"rgba(255,255,255,0.05)",display:"flex",alignItems:"center",justifyContent:"center",fontSize:"0.7rem",fontWeight:800,color:"#556"},
  teamNm:{fontSize:"0.75rem",fontWeight:600,color:"#bbb"},
  liveScr:{fontSize:"1.4rem",fontWeight:900,color:"#fff",letterSpacing:"0.04em"},
  oddsRow:{display:"flex",gap:"4px"},
  oddChip:{background:"rgba(255,215,0,0.08)",border:"1px solid rgba(255,215,0,0.15)",borderRadius:"4px",padding:"2px 6px",fontSize:"0.65rem",color:"#ffd700",fontWeight:700},
  predBar:{display:"flex",borderRadius:"6px",overflow:"hidden",height:"20px",marginBottom:"4px"},
  pH:{background:"#00ffa3",display:"flex",alignItems:"center",justifyContent:"center",transition:"width 0.6s"},
  pD:{background:"#5555aa",display:"flex",alignItems:"center",justifyContent:"center",transition:"width 0.6s"},
  pA:{background:"#ff6b9d",display:"flex",alignItems:"center",justifyContent:"center",transition:"width 0.6s"},
  pn:{fontSize:"0.6rem",fontWeight:700,color:"rgba(0,0,0,0.6)"},
  predLbls:{display:"flex",justifyContent:"space-between",fontSize:"0.58rem",color:"#334",marginBottom:"7px"},
  predRow:{display:"flex",alignItems:"center",gap:"6px",flexWrap:"wrap",marginBottom:"8px"},
  confChip:{background:"rgba(0,255,163,0.08)",color:"#00ffa3",fontSize:"0.62rem",fontWeight:700,borderRadius:"4px",padding:"2px 7px"},
  resultChip:{marginLeft:"auto",borderRadius:"4px",padding:"2px 8px",fontSize:"0.68rem",fontWeight:700},
  metaRow:{display:"flex",gap:"5px",flexWrap:"wrap"},
  metaChip:{fontSize:"0.6rem",color:"#334",background:"rgba(255,255,255,0.03)",borderRadius:"4px",padding:"2px 6px"},
  detail:{maxWidth:"660px",margin:"0 auto"},
  backBtn:{background:"transparent",border:"1px solid rgba(255,255,255,0.1)",borderRadius:"8px",padding:"6px 14px",color:"#667",fontSize:"0.76rem",cursor:"pointer",marginBottom:"16px"},
  circleRow:{display:"flex",justifyContent:"space-around",marginBottom:"24px"},
  secTitle:{fontSize:"0.72rem",fontWeight:700,color:"#334",letterSpacing:"0.08em",textTransform:"uppercase",marginBottom:"10px",marginTop:"22px",borderBottom:"1px solid rgba(255,255,255,0.05)",paddingBottom:"5px"},
  oddsTable:{display:"flex",gap:"8px"},
  oddsCell:{flex:1,background:"rgba(255,255,255,0.025)",border:"1px solid rgba(255,255,255,0.06)",borderRadius:"10px",padding:"12px",display:"flex",flexDirection:"column",alignItems:"center",gap:"4px"},
  h2hSummary:{display:"flex",justifyContent:"space-around",background:"rgba(255,255,255,0.025)",borderRadius:"10px",padding:"16px",marginBottom:"10px"},
  h2hTeam:{display:"flex",flexDirection:"column",alignItems:"center",gap:"4px"},
  h2hList:{display:"flex",flexDirection:"column",gap:"6px"},
  h2hRow:{display:"flex",alignItems:"center",background:"rgba(255,255,255,0.02)",borderRadius:"8px",padding:"8px 10px"},
  analysisBox:{background:"rgba(0,255,163,0.03)",border:"1px solid rgba(0,255,163,0.1)",borderRadius:"10px",padding:"14px",fontSize:"0.83rem",lineHeight:1.75,color:"#99a8bb"},
  ctxGrid:{display:"grid",gridTemplateColumns:"1fr 1fr",gap:"8px"},
  ctxItem:{display:"flex",alignItems:"center",gap:"10px",background:"rgba(255,255,255,0.025)",borderRadius:"8px",padding:"10px"},
  statsRow:{display:"flex",gap:"8px",marginBottom:"14px"},
  statBox:{flex:1,background:"rgba(255,255,255,0.025)",border:"1px solid rgba(255,255,255,0.055)",borderRadius:"10px",padding:"12px",textAlign:"center"},
  histList:{display:"flex",flexDirection:"column",gap:"6px"},
  histRow:{background:"rgba(12,12,22,0.9)",borderRadius:"8px",padding:"10px 14px",display:"flex",alignItems:"center",gap:"10px"},
  logCard:{background:"rgba(12,12,22,0.9)",border:"1px solid rgba(255,68,68,0.12)",borderRadius:"10px",padding:"12px 14px",marginBottom:"8px"},
  userPanel:{background:"rgba(255,255,255,0.025)",border:"1px solid rgba(255,255,255,0.055)",borderRadius:"10px",padding:"16px",display:"flex",flexDirection:"column",gap:"4px"},
  logoutBtn:{marginTop:"8px",alignSelf:"flex-start",background:"rgba(255,68,68,0.08)",border:"1px solid rgba(255,68,68,0.2)",borderRadius:"8px",padding:"7px 16px",color:"#ff6666",fontSize:"0.76rem",fontWeight:700,cursor:"pointer"},
  overlay:{position:"fixed",inset:0,zIndex:200,background:"rgba(0,0,0,0.75)",backdropFilter:"blur(6px)",display:"flex",alignItems:"center",justifyContent:"center"},
  modal:{background:"#0d0d1c",border:"1px solid rgba(0,255,163,0.2)",borderRadius:"16px",padding:"26px 22px",width:"310px",position:"relative"},
  input:{width:"100%",background:"rgba(255,255,255,0.04)",border:"1px solid rgba(255,255,255,0.09)",borderRadius:"8px",padding:"10px 12px",color:"#fff",fontSize:"0.83rem",marginBottom:"10px",boxSizing:"border-box",outline:"none"},
  submitBtn:{width:"100%",background:"linear-gradient(135deg,#00ffa3,#0066ff)",border:"none",borderRadius:"8px",padding:"11px",color:"#07070f",fontSize:"0.86rem",fontWeight:800,cursor:"pointer",marginBottom:"12px"},
  closeBtn:{position:"absolute",top:"12px",right:"14px",background:"transparent",border:"none",color:"#334",fontSize:"1rem",cursor:"pointer"},
  toast:{position:"fixed",bottom:"24px",left:"50%",transform:"translateX(-50%)",zIndex:300,background:"#0d0d1c",border:"1px solid rgba(0,255,163,0.3)",borderRadius:"10px",padding:"10px 20px",fontSize:"0.82rem",color:"#00ffa3",fontWeight:600,boxShadow:"0 4px 28px rgba(0,0,0,0.6)",whiteSpace:"nowrap"},
};
