"""Browser test against the local synthetic preview's actual API."""
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
import json

URL="http://127.0.0.1:18897/"
ART=Path(__file__).resolve().parent/"screenshots"
ART.mkdir(exist_ok=True)

with sync_playwright() as pw:
    browser=pw.webkit.launch()
    for width in (320,390,1440):
        page=browser.new_page(viewport={"width":width,"height":844},is_mobile=width<500,has_touch=width<500,service_workers="block")
        errors=[]
        page.on("pageerror",lambda e:errors.append(str(e)))
        page.route("**/*",lambda route:route.continue_() if route.request.url.startswith(URL) else route.abort())
        page.goto(URL,wait_until="domcontentloaded")
        page.get_by_label("Логин").fill("demo")
        page.get_by_label("Пароль").fill("weekly-demo-2027")
        page.get_by_role("button",name="Войти").click()
        expect(page.get_by_role("heading",name="Недельные нормы")).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"),width
        get=lambda path: page.evaluate("""async path => {
            const r=await fetch('/api/'+path,{headers:{Authorization:'Bearer '+localStorage.getItem('onlyday:token')}});
            if(!r.ok)throw Error(await r.text()); return r.json();
        }""",path)
        assert get("onlyday")["weekly"]["annual"][0]["success"]==1
        assert next(i for i in get("indicators") if i["name"]=="Привычки 1+2")["automatic_value"]==1
        group=page.get_by_role("region",name="Недельные нормы")
        expect(group.get_by_text("2 / 3",exact=True)).to_be_visible()
        page.get_by_role("button",name="Кардиотренировки",exact=False).click()
        expect(group.get_by_text("Нормы выполнены",exact=True)).to_be_visible()
        expect(group.get_by_text("3 / 3",exact=True)).to_be_visible()
        assert get("onlyday")["weekly"]["annual"][0]["success"]==1
        assert next(i for i in get("indicators") if i["name"]=="Привычки 1+2")["automatic_value"]==1
        if width==390: page.wait_for_timeout(700); page.screenshot(path=str(ART/"weekly-day.png"),full_page=True)
        page.get_by_role("button",name="Кардиотренировки",exact=False).click()
        expect(group.get_by_text("2 / 3",exact=True)).to_be_visible()
        page.get_by_role("button",name="Аналитика",exact=True).click()
        expect(page.get_by_text("Успешные недели · 2027",exact=True)).to_be_visible()
        expect(page.get_by_text("1 / 52",exact=True)).to_be_visible()
        page.get_by_text("История недель",exact=True).click()
        page.get_by_text("4 янв. — 10 янв.",exact=False).click()
        expect(page.get_by_text("Успешная неделя",exact=True)).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"),width
        if width==390: page.wait_for_timeout(700); page.screenshot(path=str(ART/"weekly-history.png"),full_page=True)
        page.get_by_role("button",name="Каталог",exact=True).click()
        page.locator("article").filter(has_text="Кардиотренировки").get_by_role("button",name="Изменить").click()
        page.get_by_label("Недельная норма").select_option("4")
        if width==390: page.wait_for_timeout(700); page.screenshot(path=str(ART/"weekly-edit.png"),full_page=True)
        page.get_by_role("button",name="Сохранить",exact=True).click()
        expect(page.get_by_role("dialog")).not_to_be_visible()
        page.get_by_role("button",name="Сегодня",exact=True).click()
        expect(page.get_by_text("Изменения с 18 янв.",exact=True)).to_be_visible()
        data=get("onlyday")
        assert next(i for i in data["weekly"]["next_groups"][0]["items"] if i["name"]=="Кардиотренировки")["quota"]==4
        assert next(i for i in data["weekly"]["current"]["groups"][0]["items"] if i["name"]=="Кардиотренировки")["quota"]==3
        page.get_by_role("button",name="Каталог",exact=True).click()
        page.locator("article").filter(has_text="Кардиотренировки").get_by_role("button",name="Изменить").click()
        page.get_by_label("Недельная норма").select_option("3")
        page.get_by_role("button",name="Сохранить",exact=True).click()
        expect(page.get_by_role("dialog")).not_to_be_visible()
        page.get_by_role("button",name="Сегодня",exact=True).click()
        assert get("onlyday")["weekly"]["next_groups"] is None
        assert not errors,errors
        print(f"{width}px: real API login, current week, mark/undo, yearly tally, history, quota editing, layout PASS")
        page.close()
    page=browser.new_page()
    page.goto(URL);page.get_by_label("Логин").fill("demo2");page.get_by_label("Пароль").fill("weekly-demo-2027");page.get_by_role("button",name="Войти").click()
    expect(page.get_by_role("heading",name="Сегодня")).to_be_visible()
    assert page.get_by_role("heading",name="Недельные нормы").count()==0
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    print("Synthetic second account isolation PASS")
    browser.close()
