//! Opt-in, city-level weather. No location permission or IP lookup.
use super::models::{read, s, write, now};
use serde_json::{json, Value};
use std::{path::PathBuf, process::Command, sync::mpsc::Sender};

fn request(url: String) -> Result<Value, String> {
    #[cfg(windows)]
    let mut cmd = {
        use std::os::windows::process::CommandExt;
        let root = std::env::var_os("SystemRoot").ok_or("找不到系统目录")?;
        let mut cmd = Command::new(PathBuf::from(root).join("System32/curl.exe"));
        cmd.creation_flags(0x08000000);
        cmd
    };
    #[cfg(not(windows))]
    let mut cmd = Command::new("/usr/bin/curl");
    let out = cmd.args(["-q","--silent","--fail","--proto","=https","--max-time","10",
        "--max-filesize","131072","--",&url]).output().map_err(|_| "天气服务连接失败")?;
    if !out.status.success() { return Err("天气服务暂时不可用，请稍后重试".into()) }
    serde_json::from_slice(&out.stdout).map_err(|_|"天气数据格式异常".into())
}

pub fn search(city: &str) -> Result<Value,String> {
    let city=city.trim();
    if !(2..=48).contains(&city.chars().count()) { return Err("请输入 2 至 48 个字符的城市名".into()) }
    let encoded:String=city.bytes().map(|b|format!("%{b:02X}")).collect();
    let data=request(format!("https://geocoding-api.open-meteo.com/v1/search?name={encoded}&count=6&language=zh&format=json"))?;
    let mut cities=Vec::new();
    for item in data["results"].as_array().into_iter().flatten().take(6) {
        let mut names=vec![s(item,"name"),s(item,"admin1"),s(item,"country")];
        names.retain(|name| !name.is_empty());
        names.dedup();
        cities.push(json!({"name":names.join(" · "),"lat":item["latitude"],"lon":item["longitude"]}));
    }
    Ok(json!(cities))
}

fn location(city:&Value)->Result<Value,String>{
    let name=s(city,"name").trim();
    let lat=city["lat"].as_f64().filter(|v|v.abs()<=90.).ok_or("城市纬度无效")?;
    let lon=city["lon"].as_f64().filter(|v|v.abs()<=180.).ok_or("城市经度无效")?;
    if name.is_empty() || name.len()>320 {return Err("城市名无效".into())}
    Ok(json!({"name":name,"lat":lat,"lon":lon}))
}

fn current(city:&Value)->Result<Value,String>{
    let (lat,lon)=(city["lat"].as_f64().unwrap(),city["lon"].as_f64().unwrap());
    let data=request(format!("https://api.open-meteo.com/v1/forecast?latitude={lat:.2}&longitude={lon:.2}&current=temperature_2m,weather_code,is_day,wind_speed_10m&wind_speed_unit=kmh"))?;
    let c=&data["current"];
    let code=c["weather_code"].as_i64().ok_or("缺少天气数据")?;
    let (kind,label)=match code{
        71..=77|85|86=>(2,"雪"),
        51..=67|80..=82|95..=99=>(1,if code>=95{"雷雨"}else{"雨"}),
        0|1=>(if c["is_day"]==0{3}else{0},"晴"),
        45|48=>(4,"雾"),
        _=>(4,"多云")
    };
    let temperature=c["temperature_2m"].as_f64();
    let wind=c["wind_speed_10m"].as_f64();
    Ok(json!({
        "kind":kind,"label":label,"at":now(),
        "degrees":temperature.map(|t|t.round() as i64),
        "windKmh":wind.map(|v|v.round() as i64),
        "storm":matches!(code,95|96|99),
        "hot":temperature.is_some_and(|t|t>=32.),
        "windy":wind.is_some_and(|v|v>=30.)
    }))
}

pub struct Forecast {
    file: PathBuf, city: Value, value: Value, generation: u64, due:i64, busy:bool, failed:bool,
}
impl Forecast {
    pub fn new(file:PathBuf)->Self{
        let city=read(&file).and_then(|v|location(&v).ok()).unwrap_or_default();
        Self{file,city,value:Value::Null,generation:0,due:0,busy:false,failed:false}
    }
    pub fn snapshot(&self)->Value{
        json!({"city":self.city["name"],"current":self.value,"busy":self.busy,"failed":self.failed})
    }
    pub fn choose(&mut self,input:&Value)->Result<(),String>{
        let city=if input.is_null(){ Value::Null }else{location(input)?};
        write(&self.file,&city)?;
        self.city=city;
        self.value=Value::Null;
        self.generation+=1;
        self.due=0;self.busy=false;self.failed=false;
        Ok(())
    }
    pub fn refresh(&mut self,tx:&Sender<Value>){
        if self.busy || self.city.is_null() || now()<self.due {return}
        self.busy=true;
        let (city,tx,generation)=(self.city.clone(),tx.clone(),self.generation);
        std::thread::spawn(move||{
            let _=tx.send(json!({"type":"weather-result","generation":generation,"value":current(&city).ok()}));
        });
    }
    pub fn receive(&mut self,msg:&Value)->bool{
        if msg["generation"]!=self.generation {return false}
        self.busy=false;
        // Only consecutive readings for the same city can start an after-rain scene.
        let after_rain=self.value["kind"]==1 && msg["value"]["kind"]==0
            && now().saturating_sub(self.value["at"].as_i64().unwrap_or(0))<2_700_000;
        self.value=msg["value"].clone();
        if after_rain {self.value["afterRain"]=json!(true);}
        self.failed=self.value.is_null();
        self.due=now()+if self.failed {600_000}else{1_800_000};
        true
    }
}
