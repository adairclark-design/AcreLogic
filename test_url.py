import urllib.request
import ssl

ctx = ssl.create_default_context()
ctx.check_hostname = False
ctx.verify_mode = ssl.CERT_NONE

req = urllib.request.Request("https://www.rareseeds.com/catalogsearch/result/?q=tomato", headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'})
try:
    with urllib.request.urlopen(req, context=ctx) as response:
        print("catalogsearch:", response.getcode())
except Exception as e:
    print("catalogsearch error:", e)

req2 = urllib.request.Request("https://www.rareseeds.com/store/search?q=tomato", headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'})
try:
    with urllib.request.urlopen(req2, context=ctx) as response:
        print("store/search:", response.getcode())
except Exception as e:
    print("store/search error:", e)

