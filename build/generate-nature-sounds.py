"""Reproducible, original soft foley textures; no third-party recordings."""
from pathlib import Path
import wave
import numpy as np

RATE=24000
OUT=Path(__file__).resolve().parents[1]/'src'
rng=np.random.default_rng(7041)
def noise(seconds,low=150,high=1800):
    n=int(seconds*RATE);freq=np.fft.rfftfreq(n,1/RATE)
    shape=(freq/low)**2/(1+(freq/low)**2)/(1+(freq/high)**4)/np.sqrt(np.maximum(freq,80))
    value=np.fft.irfft(np.fft.rfft(rng.normal(size=n))*shape,n)
    return value/(np.std(value)+1e-9)
def mix(dst,part,at=0,gain=1):
    start=int(at*RATE);end=min(len(dst),start+len(part))
    dst[start:end]+=part[:end-start]*gain
def wood(pitch=410):
    t=np.arange(int(.4*RATE))/RATE
    env=(1-np.exp(-t/.004))*np.exp(-t/.065)
    return env*(np.sin(2*np.pi*pitch*t)+.25*np.sin(2*np.pi*pitch*2.72*t)+.09*np.sin(2*np.pi*pitch*4.1*t))+.025*noise(.4,180,1500)*np.exp(-t/.025)*(1-np.exp(-t/.002))
def drop(pitch=900,length=.2):
    t=np.arange(int(length*RATE))/RATE
    phase=2*np.pi*(pitch*t+pitch*.018*(1-np.exp(-t/.018)))
    return np.sin(phase)*(1-np.exp(-t/.004))*np.exp(-t/.045)
def write(name,x,rms=.065):
    x=x.copy();x-=np.mean(x);level=np.sqrt(np.mean(x*x));x*=min(rms/(level+1e-9),.28/(np.max(np.abs(x))+1e-9))
    x=np.clip(x,-.28,.28)
    with wave.open(str(OUT/('nature-'+name+'.wav')),'wb') as f:
        f.setnchannels(1);f.setsampwidth(2);f.setframerate(RATE);f.writeframes(np.rint(x*32767).astype('<i2').tobytes())
    print(name,round(len(x)/RATE,2),'seconds; peak',round(float(np.max(np.abs(x))),3))
mail=np.zeros(int(.65*RATE));mix(mail,wood(430));write('mail',mail)
waiting=np.zeros(int(.85*RATE));mix(waiting,wood(390));mix(waiting,wood(510),.21,.55);write('waiting',waiting)
error=np.zeros(int(.7*RATE));mix(error,wood(285));mix(error,wood(350),.18,.3);write('error',error)
t=np.arange(int(3.2*RATE))/RATE;water=noise(3.2,200,1900)*.11*(.82+.12*np.sin(2*np.pi*t/3.2)+.06*np.sin(2*np.pi*t*3/3.2))
for at in np.arange(.03,3,.075):mix(water,drop(rng.uniform(600,1350)),at,rng.uniform(.018,.055))
fade=int(.2*RATE);w=np.linspace(0,1,fade);water[:fade]=water[:fade]*w+water[-fade:]*(1-w);write('water',water[:-fade],.05)
sip=np.zeros(int(.65*RATE));mix(sip,drop(560,.28),.05,.3);mix(sip,drop(720,.23),.15,.2);tt=np.arange(len(sip))/RATE;sip+=noise(.65,180,1100)*np.exp(-((tt-.2)/.085)**2)*.055;write('sip',sip,.045)
rainbow=np.zeros(int(1.85*RATE))
for i,pitch in enumerate([660,880,990]):
    tt=np.arange(int(1.35*RATE))/RATE;bell=(np.sin(2*np.pi*pitch*tt)+.13*np.sin(2*np.pi*pitch*2.13*tt))*(1-np.exp(-tt/.018))*np.exp(-tt/.31)
    mix(rainbow,bell,i*.19,.32/(1+i*.2))
write('rainbow',rainbow,.05)
tt=np.arange(int(.9*RATE))/RATE;slide=noise(.9,220,1200)*np.sin(np.pi*tt/.9)**2*.12;mix(slide,drop(740),.55,.07);write('slide',slide,.035)
