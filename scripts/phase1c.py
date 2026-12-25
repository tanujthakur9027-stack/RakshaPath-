import os,sys,subprocess,tempfile,secrets,time,urllib.request,threading,http.server,functools
from playwright.sync_api import sync_playwright
env={k:v for k,v in os.environ.items() if not k.startswith("RAKSHAPATH_")}
env.update(PYTHONPATH="backend",RAKSHAPATH_ENV="staging",RAKSHAPATH_DATA_DIR=tempfile.mkdtemp(),RAKSHAPATH_JWT_SECRET=secrets.token_hex(40),RAKSHAPATH_CORS_ORIGINS="http://127.0.0.1:5173")
env.update(RAKSHAPATH_TEST_FIXTURES='synthetic',RAKSHAPATH_FIXTURE_PASSWORD=secrets.token_hex(20))
subprocess.run([sys.executable,'-m','raksh_path.staging_fixtures','refresh'],env=env,check=True)
def start():
 global proc
 proc=subprocess.Popen([sys.executable,"-m","uvicorn","raksh_path.api.app:app","--port","8123","--no-access-log"],env=env)
 for i in range(100):
  if proc.poll()!=None: raise Exception("startup")
  try:
   urllib.request.urlopen("http://127.0.0.1:8123/ops/status",timeout=2)
   return
  except: time.sleep(.5)
 raise Exception("timeout")
def stop():
 subprocess.run(["taskkill","/PID",str(proc.pid),"/T","/F"],stdout=subprocess.DEVNULL)
 proc.wait()
server=http.server.ThreadingHTTPServer(("127.0.0.1",5173),functools.partial(http.server.SimpleHTTPRequestHandler,directory="frontend/dist"))
threading.Thread(target=server.serve_forever,daemon=True).start()
try:
 start()
 with sync_playwright() as pw:
  b=pw.chromium.launch(channel="chrome")
  p=b.new_page()
  p.route("**/*",lambda r:r.continue_() if r.request.url.startswith(("http://127.0.0.1:5173/","http://127.0.0.1:8123/")) else r.abort())
  p.on("pageerror",lambda e:print("error",e.name))
  p.on("response",lambda r:print("UI",r.url.split("?")[0][:65],r.status) if "8123" in r.url and "shares" not in r.url else None)
  p.goto("http://127.0.0.1:5173")
  def login(page,org):
   page.set_default_timeout(9000)
   page.fill('[name=user_id]',f'test-{org}-north-one-fleet_manager')
   page.fill('[name=password]',env['RAKSHAPATH_FIXTURE_PASSWORD'])
   page.click('text=Sign in')
   page.wait_for_timeout(900)
   print(page.inner_text("body")[:300])
   page.wait_for_selector("text=fleet-"+org+"-north-one")
   page.wait_for_selector("text=Realtime connected")
  login(p,'alpha')
  p.reload()
  p.wait_for_selector("text=fleet-alpha-north-one")
  q,t=b.new_page(),b.new_page()
  for page,org in [(q,"alpha"),(t,"beta")]:
   page.goto(p.url)
   login(page,org)
  p.click("text=Sync sessions")
  q.wait_for_selector("text=Sync events 1")
  assert 'Sync events 0' in t.inner_text("body")
  t.select_option("select","citizen")
  t.wait_for_selector("text=No dashboard dataset")
  t.click("text=Log out")
  t.wait_for_selector("text=Sign in")
  for key,n in zip(["startlat","startlon","endlat","endlon"],[26,80,26.02,80.02]):
   p.fill("[name="+key+"]",str(n))
  p.click("text=Find roads")
  p.wait_for_selector("text=Road routing unavailable")
  routes=[dict(distance_m=3500+i,duration_s=600+i,geometry=dict(type="LineString",coordinates=[[80,26],[80.01,26+i*.01],[80.02,26.02]])) for i in range(2)]
  p.route("**/routing/road",lambda r:r.fulfill(json=dict(provider="osrm",data_origin="road_provider",hazard_verified=False,routes=routes)))
  p.click("text=Retry")
  p.click("text=OSRM 2")
  p.wait_for_selector("canvas")
  assert p.get_by_text("OSRM 2").get_attribute("aria-pressed")=="true"
  from PIL import Image
  from io import BytesIO
  p.wait_for_timeout(2400)
  pixels=Image.open(BytesIO(p.locator("canvas").first.screenshot())).convert("RGB")
  count=sum(1 for r,g,bv in pixels.getdata() if r>220 and 120<g<160 and 45<bv<95)
  print("Route pixels",count)
  assert count>50
  def req(path,method="GET",body=None):
   result=p.evaluate("""async ([path,method,data])=>{try{let r=await fetch('http://127.0.0.1:8123'+path.replace('TOKEN',window.key),{method,headers:{'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined});let obj=await r.json();if(obj.share_id)window.key=obj.share_id;return [r.status,obj.environment,obj.share?.lat]}catch(e){return e.message}}""",[path,method,body])
   print(method,path,result)
   return result
  for path in ["/ops/status","/auth/me","/api/v1/company/dashboard","/api/v1/transport/dashboard","/api/v1/mountain/trails","/api/v1/coastal/evacuation"]:req(path)
  for path in ["/reports","/civilian/sos","/routes"]:req(path,"POST",{})
  req("/shares","POST",dict(lat=12,lon=75))
  stop()
  p.wait_for_selector('text=Realtime connected',state='hidden')
  req("/ops/status")
  start()
  assert req('/shares/TOKEN')[0]==200
  assert req('/shares/TOKEN','DELETE')[0]==200
  assert req('/shares/TOKEN')[0]==410
  p.wait_for_selector("text=Realtime connected",timeout=30000)
  q.wait_for_selector("text=Realtime connected",timeout=30000)
  p.click("text=Sync sessions")
  q.wait_for_selector("text=Sync events 2")
  print("Reconnect delivery passed")
  b.close()
finally:
 if proc.poll()==None:stop()
