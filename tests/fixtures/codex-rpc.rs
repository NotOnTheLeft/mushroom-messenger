// Standalone test fixture, compiled in CI only. Never bundled with the app.
use std::io::{BufRead,Write};
fn main(){
 let case=std::env::var("MUSHROOM_RPC_CASE").unwrap_or_default();
 if let Ok(path)=std::env::var("MUSHROOM_RPC_PID_FILE"){let _=std::fs::write(path,std::process::id().to_string());}
 let mut reads=0;
 for line in std::io::stdin().lock().lines().map_while(Result::ok){
  let Some(offset)=line.find("\"id\":")else{continue;};
  let digits:String=line[offset+5..].chars().skip_while(|c|c.is_whitespace()).take_while(|c|c.is_ascii_digit()).collect();
  let Ok(id)=digits.parse::<u64>()else{continue;};
  // Unrelated notifications and replies must not resolve a pending request.
  println!("{{\"method\":\"fixture_notification\"}}");println!("{{\"id\":999999,\"result\":{{}}}}");
  let result=if line.contains("\"initialize\""){r#"{"result":{}}"#.to_string()}
  else if line.contains("\"account/usage/read\""){
   match case.as_str(){
    "hang"=>{let _=std::io::stdout().flush();continue;},
    "unsupported"=>r#"{"error":{"code":-32601,"message":"fixture method unavailable"}}"#.into(),
    "unauthorized"=>r#"{"error":{"code":-32000,"message":"401 fixture unauthorized"}}"#.into(),
    "missing"=>r#"{"result":{"summary":{}}}"#.into(),
    _=>r#"{"result":{"summary":{"lifetimeTokens":100,"peakDailyTokens":0},"dailyUsageBuckets":[{"startDate":"2000-01-01","tokens":0}]}}"#.into()
   }
  }else if line.contains("\"account/read\""){
   reads+=1;
   if case=="loggedout"{r#"{"result":{"account":null}}"#.into()}
   else if case=="apikey"{r#"{"result":{"account":{"type":"apiKey"}}}"#.into()}
   else if case=="switch"&&reads>1{r#"{"result":{"account":{"type":"chatgpt","email":"changed@example.com"}}}"#.into()}
   else{r#"{"result":{"account":{"type":"chatgpt","email":"fixture@example.com","planType":"fixture"}}}"#.into()}
  }else{r#"{"error":{"code":-32601,"message":"fixture unknown method"}}"#.into()};
  println!("{{\"id\":{id},{}",&result[1..]);let _=std::io::stdout().flush();
 }
}
