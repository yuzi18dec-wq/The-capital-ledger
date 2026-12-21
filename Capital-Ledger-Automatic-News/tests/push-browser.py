"""Browser UI regression with simulated push provider and OS permissions."""
from playwright.sync_api import sync_playwright
import os,json,base64
key=base64.urlsafe_b64encode(bytes(range(65))).decode().rstrip("=")
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.getenv("CHROMIUM"),args=["--no-sandbox","--disable-dev-shm-usage"])
    page=b.new_page()
    page.set_default_timeout(5000)
    errors=[];page.on("pageerror",lambda e:errors.append(str(e)))
    page.add_init_script("""(() => {
      const state={subscription:null,local:0,unsubscribed:0};
      window.pushFixture=state;
      Object.defineProperty(window,'Notification',{value:{permission:'granted',requestPermission:async()=> 'granted'},configurable:true});
      Object.defineProperty(window,'PushManager',{value:function(){},configurable:true});
      const reg={active:true,showNotification:async()=>{state.local++},update:async()=>{},pushManager:{
        getSubscription:async()=>state.subscription,subscribe:async opts=>{
          state.subscription={endpoint:'https://fcm.googleapis.com/fcm/send/fixture',options:{applicationServerKey:opts.applicationServerKey},toJSON(){return {endpoint:this.endpoint,keys:{p256dh:'fake',auth:'fake'}}},unsubscribe:async()=>{state.unsubscribed++;state.subscription=null;return true}};
          return state.subscription;
        }
      }};
      Object.defineProperty(navigator,'serviceWorker',{value:{register:async()=>reg,ready:Promise.resolve(reg),controller:true},configurable:true});
    })();""")
    mode={"registered":False,"repair":False,"test":None,"receipt":None}
    def route(r):
        path=r.request.url.split("test",1)[-1].split("?")[0]
        if path=="/": return r.fulfill(path=os.path.join(os.environ["QA_DIR"],"home.html"),content_type="text/html")
        if path=="/api/push/key": return r.fulfill(json={"publicKey":key})
        if path=="/api/push/status": return r.fulfill(json={"registered":mode["registered"],"mode":"all","delivery":None,"test":mode["test"],"receipt":mode["receipt"]})
        if path=="/api/push/subscribe": mode["registered"]=True;mode["test"]=None;return r.fulfill(json={"ok":True})
        if path=="/api/push/unsubscribe": mode["registered"]=False;mode["test"]=None;return r.fulfill(json={"ok":True})
        if path=="/api/push/test":
            mode["test"]={"state":"accepted","status":201,"reason":"Accepted by provider","deliveryId":"test-id"}
            mode["receipt"]={"deliveryId":"test-id","at":"2026-12-21T04:00:00Z"}
            return r.fulfill(json={"sent":1})
        return r.fulfill(json={"stories":[],"items":[],"watch":[],"mode":"all","companies":[],"flows":[],"sectors":[],"reports":[]})
    page.route("**/*",route)
    page.goto("https://test/")
    page.locator("#bell").click()
    page.wait_for_function("document.querySelector('#deviceStatus')?.innerText.includes('Enable device')")
    page.locator("#pushToggle").click()
    page.wait_for_function("document.querySelector('#pushDetails')?.innerText.includes('registration: active')")
    page.locator("#pushLocal").click()
    assert page.evaluate("window.pushFixture.local")==1
    page.locator("#pushTest").click()
    page.wait_for_function("document.querySelector('#pushDetails')?.innerText.includes('Device displayed alert')")
    page.locator("#pushRepair").click()
    page.wait_for_function("window.pushFixture.unsubscribed===1 && document.querySelector('#pushDetails')?.innerText.includes('registration: active')")
    page.locator("#pushToggle").click()
    page.wait_for_function("document.querySelector('#pushDetails')?.innerText.includes('No subscription')")
    assert not errors,errors
    print("PASS mocked browser enable, local display, server acceptance/receipt, repair, disable")
    b.close()
