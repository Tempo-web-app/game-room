import { Chess } from "https://cdn.jsdelivr.net/npm/chess.js@1.4.0/dist/esm/chess.js";
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const SUPABASE_URL = "https://dzceiyfdgovaszucqzlj.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_Jr-EKiXJgSRCpDZEL7RkCA_huF2Grpw";
const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
});
let userSession = null, currentProfile = null, pendingSignupEmail = "", authMode = "signin", authBusy = false;

const $ = (s) => document.querySelector(s);
const chess = new Chess();
const PIECES = { w:{k:"♔",q:"♕",r:"♖",b:"♗",n:"♘",p:"♙"}, b:{k:"♚",q:"♛",r:"♜",b:"♝",n:"♞",p:"♟"} };
const VALUE = {p:100,n:320,b:335,r:500,q:900,k:20000};
const BOT_LEVELS = [{"id":1,"name":"First Steps","elo":100,"skill":0,"depth":1},{"id":2,"name":"Learner","elo":150,"skill":0,"depth":2},{"id":3,"name":"Beginner","elo":200,"skill":1,"depth":2},{"id":4,"name":"Rookie","elo":250,"skill":1,"depth":3},{"id":5,"name":"Casual","elo":300,"skill":2,"depth":3},{"id":6,"name":"Improving","elo":400,"skill":2,"depth":4},{"id":7,"name":"Club Player","elo":500,"skill":3,"depth":5},{"id":8,"name":"Tactician","elo":600,"skill":4,"depth":5},{"id":9,"name":"Strategist","elo":700,"skill":5,"depth":6},{"id":10,"name":"Competent","elo":800,"skill":6,"depth":7},{"id":11,"name":"Intermediate","elo":900,"skill":7,"depth":8},{"id":12,"name":"Advanced Beginner","elo":1000,"skill":8,"depth":9},{"id":13,"name":"Skilled","elo":1150,"skill":9,"depth":10},{"id":14,"name":"Advanced","elo":1300,"skill":10,"depth":11},{"id":15,"name":"Expert","elo":1450,"skill":11,"depth":12},{"id":16,"name":"Strong Expert","elo":1600,"skill":12,"depth":13},{"id":17,"name":"Mastermind","elo":1750,"skill":13,"depth":14},{"id":18,"name":"Candidate","elo":1900,"skill":14,"depth":15},{"id":19,"name":"Master","elo":2050,"skill":15,"depth":16},{"id":20,"name":"International","elo":2200,"skill":16,"depth":17},{"id":21,"name":"Grandmaster","elo":2350,"skill":17,"depth":18},{"id":22,"name":"Super GM","elo":2500,"skill":18,"depth":19},{"id":23,"name":"Elite","elo":2650,"skill":19,"depth":20},{"id":24,"name":"World Champion","elo":2800,"skill":20,"depth":21}];
let selectedBotId=7, currentBot=BOT_LEVELS[6];
function renderBotPicker(){
 const grid=$("#botGrid");if(!grid)return;
 grid.innerHTML=BOT_LEVELS.map(bot=>'<button type="button" class="bot-choice '+(bot.id===selectedBotId?'selected':'')+'" data-bot-id="'+bot.id+'" aria-pressed="'+(bot.id===selectedBotId)+'"><span class="bot-choice-top"><span>BOT '+String(bot.id).padStart(2,"0")+'</span><span class="bot-check">✓</span></span><strong>'+safeText(bot.name)+'</strong><span class="bot-elo">~'+bot.elo+' Elo</span></button>').join("");
 const bot=BOT_LEVELS.find(b=>b.id===selectedBotId)||BOT_LEVELS[6];
 $("#selectedBotName").textContent="Bot "+bot.id+" · "+bot.name;
 $("#selectedBotElo").textContent="Approx. "+bot.elo+" Elo";
}
function selectBot(id){const bot=BOT_LEVELS.find(b=>b.id===Number(id));if(!bot)return;selectedBotId=bot.id;renderBotPicker()}

let mode="bot", humanColor="w", selected=null, legalTargets=[], flipped=false, lastMove=null, lastAnimatedMove=null, gameRewarded=false, gameSaved=false;
let peer=null, conn=null, room="", isHost=false, onlineReady=false, botBusy=false, hintBusy=false;
let clocks={w:600,b:600}, clockTimer=null, soundOn=false, lastTip=null;
let stockfishWorker=null, engineReady=null, engineBusy=false;
const STOCKFISH_URL="https://cdn.jsdelivr.net/npm/stockfish@19.0.2/stockfish-19-lite-single.js";
function initStockfish(){
 if(stockfishWorker)return engineReady;
 engineReady=new Promise((resolve,reject)=>{
  try{
   stockfishWorker=new Worker(STOCKFISH_URL);
   const timeout=setTimeout(()=>reject(new Error("Stockfish initialization timed out")),20000);
   stockfishWorker.onmessage=e=>{
    const line=String(e.data||"");
    if(line==="uciok")stockfishWorker.postMessage("isready");
    else if(line==="readyok"){clearTimeout(timeout);resolve(true);}
   };
   stockfishWorker.onerror=()=>{clearTimeout(timeout);reject(new Error("Stockfish could not load"));};
   stockfishWorker.postMessage("uci");
  }catch(err){reject(err);}
 });
 return engineReady;
}
function stockfishSearch(fen,depth,{skillLevel=20}={}){
 return initStockfish().then(()=>new Promise((resolve,reject)=>{
  if(engineBusy){reject(new Error("Engine is busy"));return;}
  engineBusy=true;
  let scoreText="Not available", scoreCp=null, scoreMate=null, settled=false;
  let stopTimer=null, failTimer=null;
  const finish=(error,result)=>{
   if(settled)return;
   settled=true;
   clearTimeout(stopTimer);clearTimeout(failTimer);
   stockfishWorker.removeEventListener("message",onMessage);
   engineBusy=false;
   if(error)reject(error);else resolve(result);
  };
  const onMessage=e=>{
   const line=String(e.data||"");
   const cp=line.match(/\bscore cp (-?\d+)/),mate=line.match(/\bscore mate (-?\d+)/);
   if(cp){scoreCp=Number(cp[1]);scoreMate=null;scoreText=(scoreCp/100).toFixed(2)+" pawns";}
   if(mate){scoreMate=Number(mate[1]);scoreCp=null;scoreText="Mate in "+scoreMate;}
   const best=line.match(/^bestmove\s+(\S+)/);
   if(best)finish(null,{uci:best[1],evaluation:scoreText,scoreCp,scoreMate});
  };
  stockfishWorker.addEventListener("message",onMessage);
  try{
   stockfishWorker.postMessage("setoption name UCI_LimitStrength value false");
   stockfishWorker.postMessage("setoption name Skill Level value "+Math.max(0,Math.min(20,Math.round(skillLevel))));
   stockfishWorker.postMessage("position fen "+fen);
   stockfishWorker.postMessage("go depth "+depth);
   stopTimer=setTimeout(()=>{if(!settled)stockfishWorker.postMessage("stop");},12000);
   failTimer=setTimeout(()=>finish(new Error("Stockfish search timed out. Please try again.")),16000);
  }catch(error){finish(error);}
 }));
}
function uciToMove(g,uci){
 if(!uci||uci==="(none)"||uci==="0000")return null;
 const from=uci.slice(0,2),to=uci.slice(2,4),promotion=uci[4]||"q";
 return g.moves({verbose:true}).find(m=>m.from===from&&m.to===to&&(!m.promotion||m.promotion===promotion))||null;
}


let eloProfile={rating:1200,highest:1200,games:0,wins:0,losses:0,draws:0};
function renderElo(){
 const name=(($("#playerName")?.value||"").trim()||currentProfile?.display_name||"Player");
 ["#eloName","#homeEloName"].forEach(sel=>{const el=$(sel);if(el)el.textContent=name});
 ["#eloRating","#homeEloRating"].forEach(sel=>{const el=$(sel);if(el)el.textContent=eloProfile.rating});
 ["#eloPeak","#homeEloPeak"].forEach(sel=>{const el=$(sel);if(el)el.textContent="Peak "+eloProfile.highest});
 const record=eloProfile.wins+"W · "+eloProfile.draws+"D · "+eloProfile.losses+"L";
 ["#eloRecord","#homeEloRecord"].forEach(sel=>{const el=$(sel);if(el)el.textContent=record});
}
function saveElo(){renderElo()}
function updateElo(score,opponentRating,reason){
 const expected=1/(1+Math.pow(10,(opponentRating-eloProfile.rating)/400));
 const change=Math.round(32*(score-expected));
 eloProfile.rating=Math.max(100,eloProfile.rating+change);
 eloProfile.highest=Math.max(eloProfile.highest,eloProfile.rating);
 eloProfile.games++;
 if(score===1)eloProfile.wins++;else if(score===0)eloProfile.losses++;else eloProfile.draws++;
 saveElo();
 const el=$("#eloFloat");
 if(el){el.textContent=(change>=0?"+":"")+change+" ELO · "+reason;el.classList.remove("elo-pop");void el.offsetWidth;el.classList.add("elo-pop")}
 toast((change>=0?"+":"")+change+" ELO · "+reason);
}
function completeRankedBotGame(score,reason){
 if(gameRewarded)return;
 gameRewarded=true;
 if(mode!=="bot")return;
 toast("Unrated bot game finished. Your account Elo is unchanged.");
}

function authMessage(message,isError=false){
 const el=$("#authMessage"); if(!el)return;
 el.textContent=message; el.classList.toggle("error",isError); el.classList.toggle("success",!isError&&!!message);
}
function animateAuthCard(){
 const card=$(".auth-card");if(!card)return;
 card.classList.remove("auth-transition");
 void card.offsetWidth;
 card.classList.add("auth-transition");
}
function setAuthMode(next){
 authMode=next; animateAuthCard(); $("#authForm").classList.remove("hidden"); $("#verifyPanel").classList.add("hidden"); $("#recoveryPanel").classList.add("hidden"); $("#recoveryPanel").classList.add("hidden");
 const signup=next==="signup";
 $("#authEyebrow").textContent=signup?"CREATE YOUR ACCOUNT":"WELCOME BACK";
 $("#authTitle").innerHTML=signup?'Your game.<br><em>Your rating.</em>':'Welcome<br><em>back.</em>';
 $("#authDescription").textContent=signup?"Create an account to enter Chess Room. Verify your email before playing.":"Sign in to continue to your chess room.";
 $("#displayNameLabel").classList.toggle("hidden",!signup); $("#authDisplayName").classList.toggle("hidden",!signup); $("#authDisplayName").required=signup;
 $("#initialRatingBox").classList.toggle("hidden",!signup);
 $("#authPassword").autocomplete=signup?"new-password":"current-password";
 $("#authSubmit").innerHTML=signup?"CREATE ACCOUNT <span>→</span>":"SIGN IN <span>→</span>";
 $("#authSwitchText").textContent=signup?"Already have an account?":"New to Chess Room?";
 $("#authSwitch").textContent=signup?"Sign in":"Create an account";
 $("#forgotPassword").classList.toggle("hidden",signup); authMessage("");
}
function requireAuth(){
 if(!userSession?.user?.email_confirmed_at||!currentProfile){showView("auth");return false}
 return true;
}
async function loadAccountProfile(session){
 userSession=session;
 const user=session?.user;
 if(!user?.email_confirmed_at){currentProfile=null;showView("auth");$("#signOutBtn").classList.add("hidden");return false}
 const {data,error}=await supabase.from("chess_profiles").select("user_id,display_name,initial_elo,rating,wins,draws,losses").eq("user_id",user.id).single();
 if(error||!data){
  currentProfile=null;showView("auth");
  authMessage("Your account is verified, but its player profile is not ready yet. Please try again later.",true);
  return false;
 }
 currentProfile=data;
 renderGameArchive();
 eloProfile={rating:data.rating,highest:data.rating,games:(data.wins||0)+(data.draws||0)+(data.losses||0),wins:data.wins||0,draws:data.draws||0,losses:data.losses||0};
 $("#playerName").value=data.display_name||"";try{localStorage.setItem("chessroom-name",data.display_name||"")}catch{}
 $("#signOutBtn").classList.remove("hidden");
 renderElo();showView("home");setConnection("SIGNED IN");
 return true;
}
async function bootAuth(){
 setAuthMode("signin");
 const {data,error}=await supabase.auth.getSession();
 if(error){authMessage(error.message,true);return}
 if(data.session){await loadAccountProfile(data.session)}
 else{userSession=null;currentProfile=null;showView("auth");setConnection("SIGN IN REQUIRED",false)}
}
async function submitAuth(event){
 event.preventDefault();if(authBusy)return;
 authBusy=true;$("#authSubmit").disabled=true;authMessage("");
 const email=$("#authEmail").value.trim().toLowerCase(),password=$("#authPassword").value;
 try{
  if(authMode==="signup"){
   const displayName=$("#authDisplayName").value.trim();
   if(!displayName){authMessage("Choose a display name.",true);return}
   const initialElo=Number($("#initialElo").value);
   const {data,error}=await supabase.auth.signUp({email,password,options:{data:{display_name:displayName,initial_elo:initialElo}}});
   if(error)throw error;
   if(data.session&&data.user?.email_confirmed_at){await loadAccountProfile(data.session);return}
   pendingSignupEmail=email;$("#verifyEmail").textContent=email;$("#authForm").classList.add("hidden");$("#verifyPanel").classList.remove("hidden");animateAuthCard();$("#authEyebrow").textContent="ONE LAST STEP";$("#authTitle").innerHTML='Verify your<br><em>email.</em>';$("#authDescription").textContent="Your account is reserved. Confirm your email to unlock the chess room.";authMessage("A verification email has been requested. Check your inbox and spam folder.");
  }else{
   const {data,error}=await supabase.auth.signInWithPassword({email,password});
   if(error)throw error;
   if(!data.session?.user?.email_confirmed_at){pendingSignupEmail=email;$("#verifyEmail").textContent=email;$("#authForm").classList.add("hidden");$("#verifyPanel").classList.remove("hidden");authMessage("Verify your email before signing in.",true);return}
   const ok=await loadAccountProfile(data.session);if(ok)toast("Welcome back.");
  }
 }catch(error){authMessage(error.message||"Authentication failed. Please try again.",true)}
 finally{authBusy=false;$("#authSubmit").disabled=false}
}
async function verifySignup(event){
 event.preventDefault();if(authBusy)return;
 const token=$("#verifyCode").value.trim();if(!/^\d{6}$/.test(token)){authMessage("Enter the six-digit code from your email.",true);return}
 authBusy=true;const button=$("#verifyForm button");button.disabled=true;authMessage("");
 try{
  const {data,error}=await supabase.auth.verifyOtp({email:pendingSignupEmail,token,type:"signup"});
  if(error)throw error;
  if(!data.session)throw new Error("Email verification succeeded but no session was created. Sign in to continue.");
  const ok=await loadAccountProfile(data.session);if(ok)toast("Email verified. Welcome to Chess Room.");
 }catch(error){authMessage(error.message||"That code could not be verified.",true)}
 finally{authBusy=false;button.disabled=false}
}
async function resendVerification(){
 if(!pendingSignupEmail)return;
 const {error}=await supabase.auth.resend({type:"signup",email:pendingSignupEmail});
 authMessage(error?error.message:"A new verification email has been requested.",!!error);
}
async function resetPassword(){
 const email=$("#authEmail").value.trim().toLowerCase();
 if(!email){authMessage("Enter your email address first.",true);return}
 const {error}=await supabase.auth.resetPasswordForEmail(email,{redirectTo:location.origin+location.pathname});
 authMessage(error?error.message:"If an account exists for that address, a reset email has been sent.",!!error);
}
async function submitNewPassword(event){
 event.preventDefault();const password=$("#newPassword").value;
 if(password.length<8){authMessage("Use at least 8 characters.",true);return}
 const {error}=await supabase.auth.updateUser({password});
 if(error){authMessage(error.message,true);return}
 authMessage("Password updated. Sign in with your new password.");
 $("#recoveryPanel").classList.add("hidden");setAuthMode("signin");
}
supabase.auth.onAuthStateChange((event,session)=>{
 if(event==="PASSWORD_RECOVERY"){
  userSession=session;showView("auth");$("#authForm").classList.add("hidden");$("#verifyPanel").classList.add("hidden");$("#recoveryPanel").classList.remove("hidden");animateAuthCard();$("#authTitle").innerHTML='Reset your<br><em>password.</em>';$("#authDescription").textContent="Choose a new password to finish recovery.";
 }
});

async function signOut(){
 await supabase.auth.signOut();cleanupOnline();userSession=null;currentProfile=null;eloProfile={rating:1200,highest:1200,games:0,wins:0,losses:0,draws:0};
 $("#signOutBtn").classList.add("hidden");setAuthMode("signin");showView("auth");setConnection("SIGNED OUT",false);
}

function toast(msg){const el=$("#toast");el.textContent=msg;el.classList.add("show");setTimeout(()=>el.classList.remove("show"),2200)}
function showView(id){
 if(id!=="auth"&&!requireAuth())return;
 document.querySelectorAll(".view").forEach(v=>v.classList.toggle("active",v.id===id));
}
function setConnection(text,ok=true){$("#connectionStatus").innerHTML="<i></i> "+text;$("#connectionStatus i").style.background=ok?"#a9d7ad":"#e18c81"}
function safeText(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}

function gameArchiveKey(){return "chessroom-games-"+(userSession?.user?.id||"guest")}
function readGameArchive(){
 try{const value=JSON.parse(localStorage.getItem(gameArchiveKey())||"[]");return Array.isArray(value)?value:[]}catch{return []}
}
function renderGameArchive(){
 const list=$("#recentGames");if(!list)return;
 const games=readGameArchive(),wins=games.filter(g=>g.result==="win").length,draws=games.filter(g=>g.result==="draw").length,losses=games.filter(g=>g.result==="loss").length;
 $("#archiveSummary").textContent=games.length+" games · "+wins+" wins · "+draws+" draws · "+losses+" losses";
 $("#exportGameArchive").disabled=!games.length;
 if(!games.length){list.innerHTML='<div class="archive-empty">Your completed games will appear here.</div>';return}
 list.innerHTML=games.slice(0,6).map(g=>{
  const result=String(g.result||"draw"),label=result==="win"?"WIN":result==="loss"?"LOSS":"DRAW";
  const date=new Date(g.date).toLocaleDateString(undefined,{month:"short",day:"numeric",year:"numeric"});
  return '<article class="archive-row"><div class="archive-result '+result+'">'+label+'</div><div class="archive-game-main"><b>'+safeText(g.opponent||"Opponent")+'</b><small>'+safeText(date)+' · '+safeText(g.mode==="bot"?"BOT":"ONLINE")+' · '+Number(g.moves||0)+' plies</small></div><div class="archive-actions"><button class="archive-icon" type="button" data-copy-game="'+safeText(g.id)+'" aria-label="Copy PGN">PGN</button><button class="archive-icon favorite '+(g.favorite?"is-favorite":"")+'" type="button" data-favorite-game="'+safeText(g.id)+'" aria-label="Toggle favorite">'+(g.favorite?"★":"☆")+'</button></div></article>';
 }).join("");
}
function saveCompletedGame(reason="finished"){
 if(gameSaved||!userSession?.user)return;
 gameSaved=true;
 let result="draw";
 if(chess.isCheckmate()||reason==="timeout"){
  const winner=chess.turn()==="w"?"b":"w";
  result=winner===humanColor?"win":"loss";
 }
 const game={id:Date.now()+"-"+Math.random().toString(36).slice(2,7),date:new Date().toISOString(),mode,opponent:mode==="bot"?"Bot "+currentBot.id+" · "+currentBot.name+" (~"+currentBot.elo+" Elo)":"Online opponent",result,reason,moves:chess.history().length,pgn:chess.pgn(),favorite:false};
 const games=readGameArchive();games.unshift(game);
 try{localStorage.setItem(gameArchiveKey(),JSON.stringify(games.slice(0,100)))}catch{toast("Could not save this game on the device.");return}
 renderGameArchive();
}
function handleGameArchiveClick(event){
 const favorite=event.target.closest("[data-favorite-game]");
 if(favorite){
  const id=favorite.dataset.favoriteGame,games=readGameArchive(),game=games.find(g=>g.id===id);
  if(game)game.favorite=!game.favorite;
  localStorage.setItem(gameArchiveKey(),JSON.stringify(games));renderGameArchive();return;
 }
 const copy=event.target.closest("[data-copy-game]");
 if(copy){
  const game=readGameArchive().find(g=>g.id===copy.dataset.copyGame);
  if(!game)return;
  navigator.clipboard?.writeText(game.pgn||"").then(()=>toast("PGN copied.")).catch(()=>toast("Clipboard unavailable in this browser."));
 }
}
async function exportGameArchive(){
 const games=readGameArchive();
 if(!games.length)return toast("There are no completed games to export.");
 const pgn=games.map(g=>g.pgn).filter(Boolean).join("\n\n");
 try{await navigator.clipboard.writeText(pgn);toast("All game PGNs copied.")}catch{toast("Clipboard unavailable in this browser.")}
}
function newGame(){chess.reset();gameRewarded=false;gameSaved=false;selected=null;legalTargets=[];lastMove=null;clocks={w:600,b:600};hideGameOver();render();updateStatus();updateHistory();updateClocks();if(mode==="bot"&&humanColor==="b")setTimeout(botMove,450)}
function startClock(){clearInterval(clockTimer);clockTimer=setInterval(()=>{if(chess.isGameOver()||!$("#game").classList.contains("active"))return;const turn=chess.turn();clocks[turn]=Math.max(0,clocks[turn]-1);updateClocks();if(clocks[turn]===0){clearInterval(clockTimer);const winner=turn==="w"?"b":"w";completeRankedBotGame(winner===humanColor?1:0,winner===humanColor?"Win on time":"Loss on time");saveCompletedGame("timeout");showGameOver(winner==="w"?"White wins on time":"Black wins on time","The clock ran out.");}},1000)}
function updateClocks(){const fmt=n=>Math.floor(n/60)+":"+String(n%60).padStart(2,"0");$("#whiteClock").textContent=fmt(clocks.w);$("#blackClock").textContent=fmt(clocks.b);$("#whiteClock").classList.toggle("active-clock",chess.turn()==="w");$("#blackClock").classList.toggle("active-clock",chess.turn()==="b")}
function render(){
 const board=$("#board");
 const previous=new Map([...board.querySelectorAll(".square")].map(el=>[el.dataset.square,el.querySelector(".piece")?.getBoundingClientRect()]).filter(([,rect])=>rect));
 const shouldAnimate=!!lastMove&&lastMove!==lastAnimatedMove&&document.body.dataset.animation!=="off";
 board.innerHTML="";
 const files="abcdefgh",ranks=flipped?[1,2,3,4,5,6,7,8]:[8,7,6,5,4,3,2,1],cols=flipped?[7,6,5,4,3,2,1,0]:[0,1,2,3,4,5,6,7];
 for(const rank of ranks)for(const file of cols){
  const sq=files[file]+rank,piece=chess.get(sq),btn=document.createElement("button");
  btn.className="square "+(((file+rank)%2===0)?"light":"dark");btn.dataset.square=sq;
  btn.setAttribute("role","gridcell");btn.setAttribute("aria-label",sq+(piece?" "+piece.color+" "+piece.type:" empty"));
  if(selected===sq)btn.classList.add("selected");
  if(lastMove&&(lastMove.from===sq||lastMove.to===sq))btn.classList.add("lastmove");
  if(piece&&piece.type==="k"&&piece.color===chess.turn()&&chess.isCheck())btn.classList.add("check-square");
  if(legalTargets.includes(sq))btn.classList.add(piece?"capture":"legal");
  if(piece){const span=document.createElement("span");span.className="piece "+(piece.color==="w"?"white":"black")+" "+(document.documentElement.dataset.pieceStyle||"standard");span.textContent=PIECES[piece.color][piece.type];btn.append(span)}
  if(file===0){const c=document.createElement("span");c.className="coord rank";c.textContent=rank;btn.append(c)}
  if(rank===(flipped?1:8)){const c=document.createElement("span");c.className="coord file";c.textContent=files[file];btn.append(c)}
  btn.addEventListener("click",()=>squareClick(sq));board.append(btn);
  const node=btn.querySelector(".piece"),oldSquare=shouldAnimate&&lastMove.to===sq?lastMove.from:sq,old=previous.get(oldSquare);
  if(old&&node&&shouldAnimate){const now=btn.getBoundingClientRect(),dx=old.left-now.left,dy=old.top-now.top;if(dx||dy){node.style.animation="none";node.style.transform=`translate(${dx}px,${dy}px)`;node.style.transition="none";requestAnimationFrame(()=>{node.style.transition="transform var(--piece-anim,.2s) cubic-bezier(.2,.75,.25,1)";node.style.transform="translate(0,0)"})}}
 }
 if(shouldAnimate)lastAnimatedMove=lastMove;
}
function squareClick(sq){if(chess.isGameOver()||botBusy||hintBusy)return;if(mode==="online"&&(!onlineReady||chess.turn()!==humanColor))return;if(mode==="bot"&&chess.turn()!==humanColor)return;const p=chess.get(sq);if(selected){const options=chess.moves({square:selected,verbose:true}).filter(m=>m.to===sq);if(options.length){let promotion="q";if(options.some(m=>m.promotion)){const answer=prompt("Promote to queen, rook, bishop, or knight? (q/r/b/n)","q");promotion=["q","r","b","n"].includes((answer||"q").toLowerCase())?(answer||"q").toLowerCase():"q"}makeMove(selected,sq,promotion);return}}if(p&&p.color===chess.turn()){selected=sq;legalTargets=chess.moves({square:sq,verbose:true}).map(m=>m.to)}else{selected=null;legalTargets=[]}render()}
function makeMove(from,to,promotion="q"){if(mode==="online"&&!isHost){if(!conn||!conn.open){toast("Opponent connection lost.");return}conn.send({type:"move",from,to,promotion});selected=null;legalTargets=[];return}try{const move=chess.move({from,to,promotion});if(!move)return;lastMove={from,to};selected=null;legalTargets=[];render();updateStatus();updateHistory();updateClocks();if(mode==="online")sendSync();if(chess.isGameOver()){finishPosition();return}if(mode==="bot"&&chess.turn()!==humanColor){botBusy=true;setTimeout(botMove,220)}}catch(e){toast("That move is not legal.");}}
function updateStatus(){const turn=chess.turn()==="w"?"White":"Black";let text=turn+" to move.";if(chess.isCheck())text+=" Check.";if(chess.isCheckmate())text="Checkmate.";else if(chess.isStalemate())text="Draw by stalemate.";else if(chess.isThreefoldRepetition())text="Draw by threefold repetition.";else if(chess.isInsufficientMaterial())text="Draw: insufficient material.";else if(chess.isDraw())text="Draw.";$("#statusMessage").textContent=text;$("#turnPill").textContent=chess.isGameOver()?"FINISHED":(chess.turn()===humanColor?"YOUR TURN":mode==="bot"?"BOT THINKING":"OPPONENT'S TURN");$("#meDetail").textContent=(humanColor==="w"?"White":"Black")+" · "+(chess.turn()===humanColor?"Your turn":"Waiting");}
function updateHistory(){const hist=chess.history();$("#moveCount").textContent=hist.length+" PLY";if(!hist.length){$("#moveList").innerHTML='<span class="muted">Moves will appear here.</span>';return}let html="";for(let i=0;i<hist.length;i+=2){html+='<div class="move-pair"><span class="move-no">'+(Math.floor(i/2)+1)+'.</span><span>'+safeText(hist[i]||"")+'</span><span>'+safeText(hist[i+1]||"")+'</span></div>'}$("#moveList").innerHTML=html;$("#moveList").scrollTop=$("#moveList").scrollHeight}
function finishPosition(){clearInterval(clockTimer);saveCompletedGame("finished");if(chess.isCheckmate()){const winner=chess.turn()==="w"?"b":"w";completeRankedBotGame(winner===humanColor?1:0,winner===humanColor?"Victory":"Defeat")}else completeRankedBotGame(0.5,"Draw");if(chess.isCheckmate())showGameOver((chess.turn()==="w"?"Black":"White")+" wins by checkmate","The king has no legal escape.");else if(chess.isStalemate())showGameOver("Draw by stalemate","The player to move has no legal move, but is not in check.");else showGameOver("Draw",chess.isThreefoldRepetition()?"Threefold repetition.":chess.isInsufficientMaterial()?"Insufficient material.":"Draw agreed or 50-move rule.");}
function showGameOver(title,desc){$("#overTitle").textContent=title;$("#overText").textContent=desc;$("#gameOver").classList.remove("hidden")}
function hideGameOver(){$("#gameOver").classList.add("hidden")}
function startBot(botId=selectedBotId,colorChoice=$("#botColor")?.value||"random"){
 if(!requireAuth())return;
 const chosen=BOT_LEVELS.find(b=>b.id===Number(botId))||BOT_LEVELS[6];
 selectedBotId=chosen.id;currentBot=chosen;
 cleanupOnline();mode="bot";
 humanColor=colorChoice==="random"?(Math.random()<0.5?"w":"b"):colorChoice;
 $("#gameMode").textContent="SINGLE PLAYER";$("#gameHeading").textContent="You vs "+currentBot.name;
 $("#opName").textContent="Bot "+currentBot.id+" · "+currentBot.name;
 $("#opDetail").textContent=(humanColor==="w"?"Black":"White")+" · ~"+currentBot.elo+" Elo";
 $("#meName").textContent="You";$("#meAvatar").textContent=humanColor==="w"?"♔":"♚";$("#opAvatar").textContent=humanColor==="w"?"♚":"♔";
 $("#meDetail").textContent=(humanColor==="w"?"White":"Black")+" · Your turn";
 $("#activeBotLabel").textContent="Bot "+currentBot.id+" · "+currentBot.name;
 $("#activeBotElo").textContent="~"+currentBot.elo+" Elo · Stockfish 19";
 $("#botSettings").classList.remove("hidden");$("#undoBtn").disabled=false;
 showView("game");newGame();startClock();
}
function openOnline(){if(!requireAuth())return;cleanupOnline();mode="online";$("#botSettings").classList.add("hidden");$("#gameMode").textContent="ONLINE MATCH";$("#gameHeading").textContent="Private chess room";showView("online")}
function showOnlineGame(color){humanColor=color;$("#gameMode").textContent="ONLINE MATCH · "+(isHost?"HOST":"GUEST");$("#gameHeading").textContent="Room "+room.toUpperCase();$("#opName").textContent=isHost?"Opponent":"Room host";$("#opDetail").textContent=(color==="w"?"Black":"White")+" · Online";$("#meName").textContent="You";$("#meDetail").textContent=(color==="w"?"White":"Black")+" · Online";$("#meAvatar").textContent=color==="w"?"♔":"♚";$("#opAvatar").textContent=color==="w"?"♚":"♔";$("#undoBtn").disabled=true;$("#botSettings").classList.add("hidden");showView("game");newGame();onlineReady=true;startClock()}
function cleanupOnline(){if(conn){try{conn.close()}catch{}}if(peer){try{peer.destroy()}catch{}}conn=null;peer=null;onlineReady=false;room="";isHost=false;clearInterval(clockTimer)}
function createOnline(){if(!requireAuth())return;cleanupOnline();mode="online";isHost=true;humanColor="w";room=Math.random().toString(36).slice(2,8).toUpperCase();const peerId="chessroom-"+room.toLowerCase();$("#hostInfo").classList.remove("hidden");$("#hostInfo").innerHTML='<div class="kicker">YOUR ROOM CODE</div><strong class="room-code">'+room+'</strong><button class="action" id="copyRoom">COPY CODE</button><p class="muted">Waiting for your opponent to connect…</p>';$("#copyRoom").onclick=()=>navigator.clipboard?.writeText(room).then(()=>toast("Room code copied")).catch(()=>toast("Room code: "+room));setConnection("CONNECTING");peer=new window.Peer(peerId);peer.on("open",()=>{setConnection("ROOM OPEN");toast("Room created. Share your code.");});peer.on("connection",c=>{if(conn){c.close();return}conn=c;wireHostConnection();showOnlineGame("w");toast("Opponent connected! You play White.");});peer.on("error",e=>{setConnection("CONNECTION ERROR",false);toast("Could not create room: "+e.type);});}
function joinOnline(){if(!requireAuth())return;cleanupOnline();mode="online";isHost=false;humanColor="b";room=$("#joinCode").value.trim().toUpperCase();if(!/^[A-Z0-9]{6}$/.test(room)){toast("Enter a valid 6-character room code.");return}setConnection("CONNECTING");peer=new window.Peer();peer.on("open",()=>{conn=peer.connect("chessroom-"+room.toLowerCase(),{reliable:true});conn.on("open",()=>{showOnlineGame("b");conn.send({type:"hello"});setConnection("CONNECTED");toast("Connected. You play Black.");});conn.on("data",onGuestData);conn.on("close",()=>{onlineReady=false;toast("Host disconnected.");setConnection("DISCONNECTED",false)});});peer.on("error",e=>{setConnection("CONNECTION ERROR",false);toast(e.type==="peer-unavailable"?"Room not found. Check the code.":"Connection failed: "+e.type)});}
function wireHostConnection(){conn.on("open",()=>{});conn.on("data",msg=>{if(msg?.type==="hello"){conn.send({type:"sync",moves:chess.history({verbose:true}).map(m=>({from:m.from,to:m.to,promotion:m.promotion}))});return}if(msg?.type==="move"&&onlineReady&&chess.turn()==="b"){try{const m=chess.move({from:msg.from,to:msg.to,promotion:msg.promotion||"q"});if(!m)return;lastMove={from:m.from,to:m.to};selected=null;legalTargets=[];render();updateStatus();updateHistory();sendSync();if(chess.isGameOver())finishPosition()}catch{conn.send({type:"error",message:"Illegal move rejected."})}}});conn.on("close",()=>{onlineReady=false;toast("Opponent disconnected.");setConnection("OPPONENT LEFT",false)});}
function sendSync(){if(conn?.open)conn.send({type:"sync",moves:chess.history({verbose:true}).map(m=>({from:m.from,to:m.to,promotion:m.promotion}))})}
function onGuestData(msg){if(msg?.type==="sync"){try{chess.reset();for(const m of msg.moves)chess.move(m);const h=chess.history({verbose:true});lastMove=h.length?{from:h[h.length-1].from,to:h[h.length-1].to}:null;selected=null;legalTargets=[];render();updateStatus();updateHistory();updateClocks();if(chess.isGameOver()){if(mode==="online")gameRewarded=true;finishPosition()}}catch{toast("Received an invalid game update.")}}else if(msg?.type==="error")toast(msg.message||"Move rejected.");}
function evaluate(g){if(g.isCheckmate())return -99999;if(g.isDraw())return 0;let score=0;const center=["d4","e4","d5","e5","c4","f4","c5","f5"];for(const file of "abcdefgh")for(let rank=1;rank<=8;rank++){const sq=file+rank,p=g.get(sq);if(!p)continue;let v=VALUE[p.type];const advance=p.color==="w"?rank-1:8-rank;const central=center.includes(sq)?1:0;if(p.type==="p")v+=advance*8+central*10;if(p.type==="n"||p.type==="b")v+=central*18;if(p.type==="k"&&g.history().length<20)v-=Math.abs(4.5-"abcdefgh".indexOf(file))*5;score+=p.color==="w"?v:-v}return score}
function moveOrder(m){return (m.captured?VALUE[m.captured]*10-VALUE[m.piece]:0)+(m.promotion?VALUE[m.promotion]:0)+(m.san?.includes("+")?40:0)}
function search(g,depth,alpha=-Infinity,beta=Infinity,ply=0){if(g.isCheckmate())return -100000+ply;if(g.isDraw()||g.isStalemate())return 0;if(depth<=0)return (g.turn()==="w"?1:-1)*evaluate(g);const moves=g.moves({verbose:true}).sort((a,b)=>moveOrder(b)-moveOrder(a));if(!moves.length)return 0;let best=-Infinity;for(const m of moves){g.move({from:m.from,to:m.to,promotion:m.promotion});const val=-search(g,depth-1,-beta,-alpha,ply+1);g.undo();if(val>best)best=val;if(val>alpha)alpha=val;if(alpha>=beta)break}return best}
function findBestMove(g,depth){const moves=g.moves({verbose:true});if(!moves.length)return null;let best=-Infinity,candidates=[];for(const m of moves.sort((a,b)=>moveOrder(b)-moveOrder(a))){g.move({from:m.from,to:m.to,promotion:m.promotion});const score=-search(g,depth-1,-Infinity,Infinity,1);g.undo();if(score>best){best=score;candidates=[{m,score}]}else if(score>=best-18)candidates.push({m,score})}return {move:candidates[Math.floor(Math.random()*Math.min(candidates.length,depth===1?4:2))].m,score:best}}
function describeMove(g,m){if(m.san?.includes("#"))return "This is checkmate. It ends the game immediately.";if(m.san?.includes("+"))return "This gives check, forcing the opponent to respond to the king's threat.";if(m.flags?.includes("k")||m.flags?.includes("q"))return "Castling moves your king to safety and brings a rook toward the center.";if(m.captured)return "This captures the opponent's "+pieceName(m.captured)+". Check whether the recapture is safe before playing it.";if(m.promotion)return "Promote the pawn, usually to a queen, and create a decisive material advantage.";const center=["d4","e4","d5","e5"];if(center.includes(m.to))return "This move fights for the center, giving your pieces more useful squares and influence.";const piece=g.get(m.from);if(piece?.type==="n"||piece?.type==="b")return "Develops a minor piece toward a more active square and helps prepare your next phase.";if(piece?.type==="p")return "Improves your pawn structure and opens lines for your pieces. Check the opponent's replies before committing.";return "Improves your piece activity. The search found this move to be the strongest continuation in the current position."}
function pieceName(p){return ({p:"pawn",n:"knight",b:"bishop",r:"rook",q:"queen",k:"king"})[p]||"piece"}
async function think(){
 if(hintBusy||chess.isGameOver()||(mode==="online"&&chess.turn()!==humanColor))return;
 hintBusy=true;$("#thinking").hidden=false;$("#thinkBtn").disabled=true;
 $("#tipContent").innerHTML='<div class="thinking"><span class="spinner"></span> Stockfish is analyzing the position…</div>';
 try{
  const depth=16;
  const result=await stockfishSearch(chess.fen(),depth,{skillLevel:20});
  const m=uciToMove(new Chess(chess.fen()),result.uci);
  if(!m)throw new Error("No legal move returned");
  lastTip=m;
  $("#tipContent").innerHTML='<div class="tip-result"><span class="tip-move">'+safeText(m.san)+'</span><span class="tip-eval">STOCKFISH · DEPTH '+depth+'</span><p>'+safeText(describeMove(chess,m))+'</p><small>Engine evaluation: '+safeText(result.evaluation)+'. This is an estimate of the current position.</small><div style="margin-top:14px"><button class="action primary" id="playTip">PLAY THIS MOVE →</button></div></div>';
  $("#playTip").onclick=()=>{if(mode==="online"&&chess.turn()!==humanColor)return toast("It is not your turn.");makeMove(m.from,m.to,m.promotion||"q")};
 }catch(err){
  toast("Stockfish unavailable. Using local analysis instead.");
  const fallback=findBestMove(new Chess(chess.fen()),2);
  if(fallback){const m=fallback.move;$("#tipContent").textContent="Suggested move: "+m.san+". "+describeMove(chess,m)}
 }finally{hintBusy=false;$("#thinking").hidden=true;$("#thinkBtn").disabled=false;}
}
async function botMove(){
 if(mode!=="bot"||chess.isGameOver()||chess.turn()===humanColor){botBusy=false;return}
 botBusy=true;$("#statusMessage").textContent="Stockfish is thinking…";
 try{
  const depth=currentBot.depth;
  const result=await stockfishSearch(chess.fen(),depth,{skillLevel:currentBot.skill});
  const m=uciToMove(chess,result.uci);
  if(!m)throw new Error("No legal move returned");
  chess.move({from:m.from,to:m.to,promotion:m.promotion||"q"});
  lastMove={from:m.from,to:m.to};render();updateHistory();updateStatus();updateClocks();
  if(chess.isGameOver())finishPosition();
 }catch(err){
  toast("Stockfish failed to load. Using the backup bot.");
  const result=findBestMove(chess,Math.max(1,Math.min(3,Math.ceil(currentBot.depth/7))));
  if(result){const m=result.move;chess.move({from:m.from,to:m.to,promotion:m.promotion||"q"});lastMove={from:m.from,to:m.to};render();updateHistory();updateStatus();updateClocks();if(chess.isGameOver())finishPosition();}
 }finally{botBusy=false;}
}

function initPersonalization(){
 const get=(k,d)=>{try{return localStorage.getItem("chessroom-"+k)||d}catch{return d}};
 const set=(k,v)=>{try{localStorage.setItem("chessroom-"+k,v)}catch{}};
 const theme=$("#boardTheme"),pieces=$("#pieceStyle"),speed=$("#animationSpeed");
 theme.value=get("theme","classic");pieces.value=get("pieces","standard");speed.value=get("animation","normal");const savedName=get("name","");$("#playerName").value=savedName;$("#playerName").oninput=()=>{set("name",$("#playerName").value);renderElo()};$("#playerName").onchange=async()=>{if(!userSession?.user||!currentProfile)return;const name=$("#playerName").value.trim();if(!name||name.length>18){toast("Display name must be 1–18 characters.");$("#playerName").value=currentProfile.display_name;return}const {error}=await supabase.from("chess_profiles").update({display_name:name}).eq("user_id",userSession.user.id);if(error){toast("Could not save display name: "+error.message);$("#playerName").value=currentProfile.display_name;return}currentProfile.display_name=name;set("name",name);renderElo();toast("Display name saved.")};renderElo();
 document.documentElement.dataset.boardTheme=theme.value;
 document.documentElement.dataset.pieceStyle=pieces.value;
 document.body.dataset.animation=speed.value;
 document.body.classList.toggle("anim-off",speed.value==="off");
 document.body.classList.toggle("anim-"+speed.value,speed.value!=="off");
 theme.onchange=()=>{document.documentElement.dataset.boardTheme=theme.value;set("theme",theme.value);render()};
 pieces.onchange=()=>{document.documentElement.dataset.pieceStyle=pieces.value;set("pieces",pieces.value);render()};
 speed.onchange=()=>{document.body.dataset.animation=speed.value;document.body.classList.toggle("anim-off",speed.value==="off");["fast","normal","slow"].forEach(x=>document.body.classList.toggle("anim-"+x,speed.value===x));set("animation",speed.value)};
 $("#analysisDepth").oninput=()=>$("#depthValue").textContent=$("#analysisDepth").value;
}
function whiteScore(result,fen){
 if(result.scoreMate!==null&&result.scoreMate!==undefined)return (result.scoreMate>0?100000:-100000)*(fen.split(" ")[1]==="w"?1:-1);
 if(result.scoreCp===null||result.scoreCp===undefined)return 0;
 return result.scoreCp*(fen.split(" ")[1]==="w"?1:-1);
}
async function analyzePosition(){
 if(hintBusy||botBusy)return;
 const depth=Number($("#analysisDepth").value),fen=chess.fen();
 $("#analyzeBtn").disabled=true;$("#analysisResult").innerHTML='<span class="thinking">Stockfish is calculating…</span>';
 try{
  const result=await stockfishSearch(fen,depth,{skillLevel:20}),m=uciToMove(new Chess(fen),result.uci);
  $("#analysisResult").innerHTML='<strong>'+safeText(result.evaluation)+'</strong><br>Best move: <strong>'+safeText(m?.san||"—")+'</strong><br><span class="pv">Depth '+depth+' · Position: '+safeText(fen)+'</span>';
 }catch(e){$("#analysisResult").textContent="Analysis engine unavailable: "+e.message}
 finally{$("#analyzeBtn").disabled=false}
}
function historyPositions(){
 const replay=new Chess(),positions=[replay.fen()];
 for(const m of chess.history({verbose:true})){replay.move({from:m.from,to:m.to,promotion:m.promotion});positions.push(replay.fen())}
 return positions;
}
async function coachLastMove(){
 if(hintBusy||botBusy)return;
 const history=chess.history({verbose:true});
 if(!history.length){$("#coachResult").textContent="Play at least one move first. Your coach needs something to review.";return}
 const depth=Math.min(16,Math.max(10,Number($("#analysisDepth").value))),positions=historyPositions();
 const beforeFen=positions[positions.length-2],afterFen=positions[positions.length-1],move=history[history.length-1];
 $("#coachBtn").disabled=true;$("#coachResult").innerHTML='<span class="thinking">Comparing the position before and after your last move…</span>';
 try{
  const before=await stockfishSearch(beforeFen,depth,{skillLevel:20});
  const best=uciToMove(new Chess(beforeFen),before.uci);
  const after=await stockfishSearch(afterFen,depth,{skillLevel:20});
  const beforeWhite=whiteScore(before,beforeFen),afterWhite=whiteScore(after,afterFen);
  const mover=beforeFen.split(" ")[1]==="w"?1:-1;
  const loss=(beforeWhite-afterWhite)*mover;
  let verdict,detail;
  if(best&&best.from===move.from&&best.to===move.to){verdict="Best move";detail="You found Stockfish’s top move. Keep looking for moves that improve your position this cleanly."}
  else if(loss>180){verdict="Blunder";detail="This move appears to lose significant evaluation. Stockfish preferred "+best?.san+". Look for checks, captures and threats before moving."}
  else if(loss>70){verdict="Inaccuracy";detail="The move gives up some advantage. A stronger continuation was "+best?.san+". Compare what the engine keeps protected."}
  else if(loss>25){verdict="Small mistake";detail="Your move is playable, but "+best?.san+" keeps the position a little better."}
  else{verdict="Solid move";detail="The evaluation barely changed. Your move keeps the position stable."}
  $("#coachResult").innerHTML='<strong>'+verdict+'</strong><br>'+safeText(detail)+'<br><span class="pv">Engine comparison · depth '+depth+' · evaluation change '+(loss/100).toFixed(2)+' pawns</span>';
 }catch(e){$("#coachResult").textContent="Coach unavailable: "+e.message}
 finally{$("#coachBtn").disabled=false}
}

function undo(){if(mode!=="bot"||botBusy||chess.history().length===0)return;chess.undo();gameSaved=false;if(chess.turn()!==humanColor&&chess.history().length)chess.undo();lastMove=null;selected=null;legalTargets=[];render();updateHistory();updateStatus();updateClocks();hideGameOver()}
$("#recentGames").addEventListener("click",handleGameArchiveClick);
$("#exportGameArchive").onclick=exportGameArchive;
$("#authForm").addEventListener("submit",submitAuth);
$("#verifyForm").addEventListener("submit",verifySignup);
$("#recoveryForm").addEventListener("submit",submitNewPassword);
$("#authSwitch").onclick=()=>setAuthMode(authMode==="signup"?"signin":"signup");
$("#resendCode").onclick=resendVerification;
$("#backToAuth").onclick=()=>{setAuthMode("signup");$("#authEmail").value=pendingSignupEmail};
$("#forgotPassword").onclick=resetPassword;
$("#signOutBtn").onclick=signOut;
$("#initialElo").oninput=()=>$("#initialEloValue").textContent=$("#initialElo").value;
$("#playBot").onclick=()=>{if(requireAuth()){renderBotPicker();showView("botSelect")}};
$("#botGrid").addEventListener("click",event=>{const card=event.target.closest("[data-bot-id]");if(card)selectBot(card.dataset.botId)});
$("#startSelectedBot").onclick=()=>startBot(selectedBotId,$("#botColor").value);
$("#changeBotBtn").onclick=()=>{selectedBotId=currentBot.id;renderBotPicker();showView("botSelect")};$("#openOnline").onclick=()=>{if(requireAuth())openOnline()};$("#createOnline").onclick=createOnline;$("#joinOnline").onclick=joinOnline;$("#thinkBtn").onclick=think;$("#undoBtn").onclick=undo;$("#newGameBtn").onclick=()=>{if(mode==="online"){if(isHost){newGame();sendSync()}else toast("Only the host can restart the online match.")}else newGame()};$("#flipBoard").onclick=()=>{flipped=!flipped;render()};$("#rematch").onclick=()=>{if(mode==="online"&&!isHost){toast("Ask the host to start a rematch.");return}newGame();if(mode==="online")sendSync();startClock()};$("#closeOver").onclick=hideGameOver;$("#analyzeBtn").onclick=analyzePosition;$("#coachBtn").onclick=coachLastMove;$("#soundToggle").onclick=()=>{soundOn=!soundOn;$("#soundToggle").textContent="SOUND "+(soundOn?"ON":"OFF")};document.querySelectorAll("[data-home]").forEach(b=>b.onclick=()=>{cleanupOnline();showView("home");setConnection("READY")});
initPersonalization();renderBotPicker();renderElo();renderGameArchive();render();updateStatus();updateHistory();bootAuth();