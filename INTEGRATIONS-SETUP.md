# تشغيل الربط مع Google Ads وFacebook وInstagram وWhatsApp

الموقع جاهز للربط من ناحية الكود، والناقص مفاتيح من حساباتك على كل منصة. الخطوات لكل منصة على نفس الشكل:

1. **تعمل المفاتيح من موقع المنصة.** الخطوات تحت.
2. **تحفظها بالسكريبت ده.** بيخفي أي مفتاح سري وانت بتكتبه:
   ```powershell
   powershell -ExecutionPolicy Bypass -File server\set-integrations.ps1
   ```
3. **تعيد تشغيل السيرفر.**
4. **تربط من الموقع:** من صفحة **التكاملات** دوس **ربط** على المنصة. الموقع بيبعتك تسجّل دخول وتوافق، وبعدين يرجّعك. الحالة مش هتبقى «متصل» غير لما المنصة نفسها تقبل المفاتيح.

**المزامنة اليومية:** بعد ما تربط وتختار الحسابات، الموقع بيسحب النتائج لوحده مرة كل يوم من الساعة 6 الصبح بتوقيت الشركة. لو السيرفر كان مقفول ساعتها، بيعملها أول ما يشتغل. وزرار «مزامنة الآن» لسه موجود.

أسماء القوائم في مواقع المنصات ممكن تختلف شوية عن المكتوب هنا، لأنهم بيغيّروها كل فترة.

---

## 1. Google Ads

**المطلوب:** حساب Google Ads، وحساب Google Cloud (مجاني).

1. **مشروع جديد:** من [console.cloud.google.com](https://console.cloud.google.com) اعمل مشروع.
2. **تفعيل الـ API:** من **APIs & Services ← Library** دوّر على **Google Ads API** وفعّله.
3. **شاشة الموافقة:** من **OAuth consent screen**:
   - اختار **External**.
   - اكتب اسم التطبيق وإيميلك.
   - في **Test users** ضيف إيميل حساب Google Ads بتاعك.
4. **مفتاح OAuth:** من **Credentials ← Create credentials ← OAuth client ID**:
   - النوع: **Web application**.
   - في **Authorized redirect URIs** حط بالظبط:
     ```
     http://localhost:4000/api/integrations/oauth/google/callback
     ```
   - انسخ الـ **Client ID** والـ **Client Secret**.
5. **Developer token:** من حساب Google Ads **Manager (MCC)**، افتح **Tools ← API Center** وخد الـ developer token.
   - لو معندكش حساب Manager، اعمل واحد مجاني من [ads.google.com/home/tools/manager-accounts](https://ads.google.com/home/tools/manager-accounts).
6. **احفظهم:** شغّل السكريبت واختار **1**.

**مهم:** الـ developer token في الأول بيكون بصلاحية **Test account** بس، يعني بيقرأ حسابات Google Ads التجريبية بس. عشان يقرأ حسابات إعلانات حقيقية، لازم تقدّم على **Basic access** من نفس صفحة API Center، وGoogle بتراجع الطلب.

---

## 2. Facebook وInstagram وMeta Ads (تطبيق واحد)

**المطلوب:**
- حساب Facebook.
- صفحة Facebook.
- لو هتربط Instagram: حساب Instagram **احترافي** (Business أو Creator) مربوط بالصفحة دي.

1. **تطبيق جديد:** من [developers.facebook.com/apps](https://developers.facebook.com/apps) اعمل تطبيق (Create App) نوعه **Business**.
2. **الخدمات:** ضيف للتطبيق **Facebook Login for Business** و**Marketing API**.
3. **رابط الرجوع:** من **Facebook Login ← Settings ← Valid OAuth Redirect URIs** حط:
   ```
   http://localhost:4000/api/integrations/oauth/meta/callback
   ```
4. **الـ Configuration:** من **Facebook Login for Business ← Configurations ← Create configuration**:
   - النوع: **User access token**.
   - اختار الصلاحيات دي: `ads_read`، `business_management`، `pages_show_list`، `pages_read_engagement`، `read_insights`، `instagram_basic`، `instagram_manage_insights`.
   - احفظ وانسخ الـ **Configuration ID**، وده رقم.
5. **المفاتيح:** من **App settings ← Basic** انسخ الـ **App ID** والـ **App Secret**.
6. **احفظهم:** شغّل السكريبت واختار **2**. هيطلب الـ App ID والـ App Secret والـ Configuration ID.

**مهم:** وهو في وضع **Development** التطبيق بيشتغل مع صفحاتك وحساباتك إنت بس، وأي حد له دور في التطبيق. ده كفاية للمناقشة. أما عشان شركة تانية تربط حساباتها، لازم **App Review** من Meta على الصلاحيات دي:
- `ads_read`
- `pages_read_engagement`
- `read_insights`
- `instagram_basic`
- `instagram_manage_insights`

---

## 3. WhatsApp Business (Cloud API)

**دي مش محتاجة السكريبت ولا إعادة تشغيل السيرفر.** كل شركة بتربط رقمها بنفسها من الموقع، والرسايل بتطلع من رقمها هي.

**المطلوب:** تطبيق Meta (ينفع نفس تطبيق الخطوة 2).

1. **إضافة واتساب:** في التطبيق دوس **Add product ← WhatsApp ← Set up**. Meta بتديك **رقم تجريبي** مجاني تجرّب منه.
2. **البيانات:** من **WhatsApp ← API Setup** انسخ:
   - **Phone number ID**.
   - **WhatsApp Business Account ID**.
3. **التوكن:**
   - الرمز اللي بيظهر في الصفحة دي **مؤقت (24 ساعة)**.
   - للاستخدام الدائم اعمل **System user** من [business.facebook.com](https://business.facebook.com) ← **Business settings ← System users**، وولّد له توكن بالصلاحيتين:
     - `whatsapp_business_messaging`
     - `whatsapp_business_management`
4. **رقم المستلم:** في وضع التجربة لازم تضيف الرقم اللي هتبعتله في **To** (لحد 5 أرقام).
5. **الربط:** من الموقع افتح **التكاملات ← واتساب للأعمال ← ربط**، والصق الرقمين والتوكن. الموقع بيتأكد منهم عند Meta الأول، ومش بيحفظ حاجة لو غلط.

التوكن بيتحفظ مشفّر، ومحدش يقدر يشوفه تاني. ولو انتهت صلاحيته، الكارت هيطلب منك تحدّثه.

**الإرسال:** من زرار **الرسائل**، بقوالب معتمدة من Meta وبعد تأكيد منك.

**استقبال الردود (اختياري):** محتاج **رابط HTTPS عام**، لأن Meta مش بتقدر توصل لـ localhost.
1. وانت بتربط، افتح **استقبال ردود العملاء** وحط الـ **App secret** (من **App settings ← Basic**).
2. بعد الربط افتح **الرسائل ← استقبال ردود العملاء**، وهتلاقي **Callback URL** و**Verify token** خاصين بشركتك.
3. حطهم في Meta في **WhatsApp ← Configuration ← Webhook**، وفعّل **messages**.

---

## لو حاجة ما اشتغلتش

| الرسالة | السبب | الحل |
|---|---|---|
| `redirect_uri_mismatch` (Google) أو «URL blocked» (Meta) | رابط الرجوع مش مكتوب بالظبط | انسخ الرابط من هنا كما هو، من غير `/` زيادة في الآخر |
| «Not configured. Set … on the server» | مفتاح ناقص، أو السيرفر متعادش تشغيله | شغّل السكريبت تاني، وبعدين أعد تشغيل السيرفر |
| Google: «access_denied» | إيميلك مش في Test users | ضيفه في OAuth consent screen |
| Instagram مش ظاهر بعد ربط Meta | حساب Instagram مش احترافي أو مش مربوط بالصفحة | من إعدادات Instagram حوّله لـ Business واربطه بالصفحة |
| Google Ads متصل بس مفيش حسابات | الـ developer token على Test access | قدّم على Basic access، أو جرّب بحساب Google Ads تجريبي |
