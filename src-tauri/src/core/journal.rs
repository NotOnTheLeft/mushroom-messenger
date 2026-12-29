//! A local growth log. It only receives counts, species numbers and dates.
use super::models::{date,n,s};
use serde_json::{json,Value};

fn today(data:&mut Value, at:i64)->&mut Value {
    let day=date(at);
    if !data["journal"].is_object() { data["journal"]=json!({}); }
    let journal=&mut data["journal"];
    if !journal["days"].is_array(){ journal["days"]=json!([]); }
    let days=journal["days"].as_array_mut().unwrap();
    if days.first().map(|d|s(d,"day"))!=Some(day.as_str()) {
        let row=days.iter().position(|d|s(d,"day")==day)
            .map(|i|days.remove(i)).unwrap_or_else(||json!({"day":day}));
        days.insert(0,row);
        days.truncate(30);
    }
    &mut days[0]
}
fn add(row:&mut Value,key:&str,amount:i64){
    if amount>0 { row[key]=json!(n(row,key).saturating_add(amount)); }
}
pub fn letter(data:&mut Value,at:i64,kind:&str){
    let row=today(data,at);
    add(row,"letters",1);
    if matches!(kind,"done"|"background"){add(row,"done",1)}
    if data["journal"]["first"].is_null(){data["journal"]["first"]=json!(date(at));}
}
pub fn growth(data:&mut Value,next:&Value,at:i64){
    let old=&data["town"];
    if !old["stats"].is_array() {return}
    let stat=|town:&Value,i:usize|town["stats"][i].as_i64().unwrap_or(0);
    let keys=stat(next,2).saturating_sub(stat(old,2));
    let harvest=stat(next,0).saturating_sub(stat(old,0));
    let love=n(next,"love").saturating_sub(n(old,"love"));
    let discovered=n(next,"seen") & !n(old,"seen") & 0xfffff;
    if keys<=0 && harvest<=0 && love<=0 && discovered==0{return}
    let row=today(data,at);
    add(row,"keys",keys);
    add(row,"harvest",harvest);
    add(row,"love",love);
    if discovered!=0 {row["seen"]=json!(n(row,"seen")|discovered)}
    let total=stat(next,2);
    for goal in [100,1000,10000,100000,1000000] {
        if total>=goal && total-keys<goal {
            data["journal"]["keys"]=json!({"day":date(at),"goal":goal});
        }
    }
    for index in [10,11] {
        let key=format!("rare{index}");
        if discovered & (1<<index)!=0 && data["journal"][&key].is_null() {
            data["journal"][key]=json!(date(at));
        }
    }
}
