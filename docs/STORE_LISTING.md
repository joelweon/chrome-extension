# Chrome 웹 스토어 등록 자료

Dusk 와 Inkline 을 웹 스토어 개발자 대시보드에 올릴 때 칸마다 넣을 값을 모았다. 대시보드는 https://chrome.google.com/webstore/devconsole 이다.

## 올릴 파일 만들기

```bash
npm run pack           # 빌드 + release/dusk-<버전>.zip, release/inkline-<버전>.zip
npm run store-assets   # 스크린샷 (언어별) · 프로모션 타일 → release/store/<폴더>/
```

- 버전은 `<폴더>/package.json` 의 `version` 을 따른다. 스토어는 이미 올린 버전보다 높은 번호만 받으므로, 다시 올릴 때는 먼저 올린다
- `release/` 는 커밋하지 않는다 (`.gitignore`)
- 일본어·중국어 스크린샷은 Noto Sans CJK 글꼴이 있어야 글자가 제대로 나온다 (`~/.local/share/fonts/NotoSansCJK-*.ttc`)
- 폴란드어·튀르키예어·우크라이나어 데모 페이지는 Noto Sans CJK 에 없는 글자(ć·ş·і 등)가 있어 Ubuntu Sans(없으면 DejaVu Sans)로 찍는다

| 대시보드 칸 | Dusk | Inkline |
|---|---|---|
| 패키지 | `release/dusk-0.1.0.zip` | `release/inkline-1.0.0.zip` |
| 스토어 아이콘 128x128 | `dusk/public/icons/icon-128.png` | `inkline/public/icons/icon-128.png` |
| 스크린샷 1280x800 (언어마다) | `release/store/dusk/<언어>/screenshot-1~2.png` (적용 전후 비교, 설정 화면) | `release/store/inkline/<언어>/screenshot-1~2.png` |
| 작은 프로모션 타일 440x280 (선택, 언어 공통) | `release/store/dusk/promo-small.png` | `release/store/inkline/promo-small.png` |

`<언어>` 는 `ko`, `en`, `ja`, `zh_CN`, `zh_TW`, `es`, `de`, `fr`, `pt_BR`, `ru`, `uk`, `pl`, `it`, `nl`, `pt_PT`, `id`, `vi`, `tr` 이다. 프로모션 타일은 스토어가 언어별로 받지 않아 영어 하나만 만든다.

## 처음 한 번: 개발자 계정

1. 대시보드에 Google 계정으로 들어가 등록비 5달러를 낸다 (한 번만 낸다)
2. 연락처 이메일을 인증한다
3. 판매자(trader) 여부를 묻는다. 돈을 받지 않는 무료 확장이면 "판매자 아님(non-trader)"을 고른다

## 언어

확장은 영어(기본), 한국어, 일본어, 중국어 간체, 중국어 번체, 스페인어, 독일어, 프랑스어, 포르투갈어(브라질), 러시아어, 우크라이나어, 폴란드어, 이탈리아어, 네덜란드어, 포르투갈어(포르투갈), 인도네시아어, 베트남어, 튀르키예어 18개 언어를 지원한다. 브라우저 언어에 맞춰 확장 이름·설명·설정 화면·도구 막대·단축키 설명이 바뀌고, 목록에 없는 언어는 영어로 보인다. 문구는 `<폴더>/public/_locales/<언어>/messages.json` 에 있다.

스토어에서는 이렇게 맞춘다.

- 이름과 요약은 zip 의 `_locales` 에서 언어별로 자동으로 가져온다. 따로 넣지 않는다
- **상세 설명과 스크린샷**은 "스토어 등록정보" 탭 위쪽의 언어 선택에서 언어를 바꿔 가며 언어마다 넣는다. 아래 각 확장의 "설명" 절에 18개 언어를 모았다 (대시보드 언어 목록과 같은 순서: 영어(기본) 다음 가나다순. 튀르키예어는 대시보드에 "터키어"로 나온다)
- 개인정보 탭(단일 목적·권한 사유)은 언어가 하나뿐이다. 심사자가 읽기 쉽게 영어 문장을 넣는다

---

## Dusk

- **카테고리**: 접근성. 외관 계열 카테고리가 대시보드 목록에 있으면 그쪽도 괜찮다

### 설명

**English (en)**

```
Turns any website into an easy-on-the-eyes dark theme.

■ On or off, site by site
· Click the toolbar icon to open the settings panel at the top right of the page.
· Press Ctrl+Shift+S to turn dark mode on or off for the site you're on.
· Turn on "apply to all sites" to darken everything except the sites you've switched off.

■ Two ways to go dark
· Dynamic mode analyzes each color on the page and replaces it with a dark color that fits its role: background, text or border. Recommended for most sites.
· Filter mode inverts the whole page. Use it on sites where dynamic mode looks off.

■ Tune each site
· Brightness, contrast, sepia and grayscale are saved per site.
· Sites that are already dark are detected and left alone.
· Optionally follow your system's dark mode setting.

■ No white flash
A dark background is laid down before the page paints, so new pages don't flash white.

■ Privacy
Settings are stored only in this browser (chrome.storage.local). Nothing about your browsing or page content is sent anywhere, and there are no analytics or ads.

You can change the shortcuts at chrome://extensions/shortcuts.
```

**Nederlands (nl)**

```
Geeft elke website een donker thema dat prettig is voor je ogen.

■ Aan of uit, site voor site
· Klik op het pictogram in de werkbalk om het instellingenpaneel rechtsboven op de pagina te openen.
· Druk op Ctrl+Shift+S om de donkere modus aan of uit te zetten voor de site waarop je bent.
· Zet 'toepassen op alle sites' aan om alles donker te maken, behalve de sites die je hebt uitgezet.

■ Twee manieren om donker te maken
· De dynamische modus analyseert elke kleur op de pagina en vervangt die door een donkere kleur die bij de rol past: achtergrond, tekst of rand. Aanbevolen voor de meeste sites.
· De filtermodus inverteert de hele pagina. Gebruik deze op sites waar de dynamische modus er niet goed uitziet.

■ Per site afstellen
· Helderheid, contrast, sepia en grijstinten worden per site opgeslagen.
· Sites die al donker zijn, worden herkend en met rust gelaten.
· Je kunt desgewenst de donkere-modusinstelling van je systeem volgen.

■ Geen witte flits
Er wordt een donkere achtergrond neergezet voordat de pagina wordt getekend, zodat nieuwe pagina's niet wit oplichten.

■ Privacy
Instellingen worden alleen in deze browser opgeslagen (chrome.storage.local). Er wordt niets over je surfgedrag of de pagina-inhoud verstuurd, en er zijn geen analyses of advertenties.

Je kunt de sneltoetsen wijzigen via chrome://extensions/shortcuts.
```

**Deutsch (de)**

```
Macht jede Website dunkel und augenschonend.

■ Website für Website ein oder aus
· Klicke auf das Symbol in der Symbolleiste, um die Einstellungen oben rechts auf der Seite zu öffnen.
· Mit Strg+Umschalt+S schaltest du den Dunkelmodus für die aktuelle Website ein oder aus.
· Mit „Auf alle Websites anwenden“ wird alles dunkel, außer den Websites, die du ausgeschaltet hast.

■ Zwei Wege zum Dunkelmodus
· Der dynamische Modus analysiert jede Farbe der Seite und ersetzt sie passend zu ihrer Rolle (Hintergrund, Text oder Rahmen) durch eine dunkle Farbe. Für die meisten Websites empfohlen.
· Der Filtermodus invertiert die ganze Seite. Nutze ihn auf Websites, auf denen der dynamische Modus nicht gut aussieht.

■ Für jede Website einstellbar
· Helligkeit, Kontrast, Sepia und Graustufen werden pro Website gespeichert.
· Bereits dunkle Websites werden erkannt und nicht verändert.
· Auf Wunsch folgt Dusk dem Dunkelmodus deines Systems.

■ Kein weißes Aufblitzen
Noch bevor die Seite gezeichnet wird, liegt ein dunkler Hintergrund bereit, damit neue Seiten nicht weiß aufblitzen.

■ Datenschutz
Einstellungen werden nur in diesem Browser gespeichert (chrome.storage.local). Nichts über deinen Browserverlauf oder Seiteninhalte wird gesendet, und es gibt weder Analyse noch Werbung.

Die Tastenkürzel änderst du unter chrome://extensions/shortcuts.
```

**Русский (ru)**

```
Делает любой сайт тёмным и приятным для глаз.

■ Включайте и выключайте для каждого сайта
· Нажмите на значок на панели инструментов, чтобы открыть панель настроек в правом верхнем углу страницы.
· Нажмите Ctrl+Shift+S, чтобы включить или выключить тёмный режим для открытого сайта.
· Включите «Применять ко всем сайтам», чтобы затемнить всё, кроме сайтов, на которых вы его выключили.

■ Два способа затемнения
· Динамический режим анализирует каждый цвет на странице и заменяет его тёмным цветом, подходящим по роли: фон, текст или рамка. Рекомендуется для большинства сайтов.
· Режим фильтра инвертирует всю страницу. Используйте его на сайтах, где динамический режим выглядит неправильно.

■ Настройка для каждого сайта
· Яркость, контрастность, сепия и оттенки серого сохраняются отдельно для каждого сайта.
· Сайты, которые уже тёмные, распознаются и остаются без изменений.
· По желанию Dusk может следовать настройке тёмного режима в системе.

■ Без белых вспышек
Тёмный фон появляется ещё до отрисовки страницы, поэтому новые страницы не вспыхивают белым.

■ Конфиденциальность
Настройки хранятся только в этом браузере (chrome.storage.local). Никакие данные о посещённых страницах и их содержимом никуда не отправляются, аналитики и рекламы нет.

Быстрые клавиши можно изменить на странице chrome://extensions/shortcuts.
```

**Tiếng Việt (vi)**

```
Biến mọi trang web thành giao diện tối dễ chịu cho mắt.

■ Bật hoặc tắt theo từng trang web
· Nhấp vào biểu tượng trên thanh công cụ để mở bảng cài đặt ở góc trên bên phải trang.
· Nhấn Ctrl+Shift+S để bật hoặc tắt chế độ tối cho trang web bạn đang xem.
· Bật “áp dụng cho mọi trang web” để làm tối tất cả, trừ những trang bạn đã tắt.

■ Hai cách làm tối
· Chế độ động phân tích từng màu trên trang và thay bằng một màu tối hợp với vai trò của nó: nền, chữ hoặc đường viền. Nên dùng cho hầu hết các trang web.
· Chế độ bộ lọc đảo màu toàn bộ trang. Hãy dùng trên những trang mà chế độ động hiển thị chưa ổn.

■ Tinh chỉnh từng trang web
· Độ sáng, độ tương phản, sepia và thang độ xám được lưu riêng cho từng trang web.
· Những trang vốn đã tối sẽ được phát hiện và giữ nguyên.
· Có thể tùy chọn làm theo cài đặt chế độ tối của hệ thống.

■ Không nháy trắng
Nền tối được phủ sẵn trước khi trang hiển thị, nên trang mới không bị nháy trắng.

■ Quyền riêng tư
Cài đặt chỉ được lưu trong trình duyệt này (chrome.storage.local). Không có thông tin nào về hoạt động duyệt web hay nội dung trang được gửi đi đâu cả, và không có công cụ phân tích hay quảng cáo.

Bạn có thể thay đổi phím tắt tại chrome://extensions/shortcuts.
```

**Español (es)**

```
Convierte cualquier web en un tema oscuro que cuida tus ojos.

■ Sitio por sitio
· Haz clic en el icono de la barra de herramientas para abrir el panel de ajustes arriba a la derecha de la página.
· Pulsa Ctrl+Shift+S para activar o desactivar el modo oscuro en el sitio actual.
· Activa "aplicar a todos los sitios" para oscurecer todo excepto los sitios que hayas desactivado.

■ Dos formas de oscurecer
· El modo dinámico analiza cada color de la página y lo sustituye por un color oscuro acorde a su función: fondo, texto o borde. Recomendado para la mayoría de los sitios.
· El modo filtro invierte toda la página. Úsalo en los sitios donde el modo dinámico no se vea bien.

■ Ajusta cada sitio
· El brillo, el contraste, el sepia y la escala de grises se guardan por sitio.
· Los sitios que ya son oscuros se detectan y se dejan como están.
· Opcionalmente, sigue el modo oscuro de tu sistema.

■ Sin destellos blancos
Se pone un fondo oscuro antes de que la página se dibuje, así que las páginas nuevas no parpadean en blanco.

■ Privacidad
Los ajustes se guardan solo en este navegador (chrome.storage.local). No se envía nada sobre tu navegación ni el contenido de las páginas, y no hay analíticas ni anuncios.

Puedes cambiar los atajos en chrome://extensions/shortcuts.
```

**Українська (uk)**

```
Робить будь-який сайт темним і приємним для очей.

■ Вмикайте й вимикайте для кожного сайту
· Натисніть значок на панелі інструментів, щоб відкрити панель налаштувань у правому верхньому куті сторінки.
· Натисніть Ctrl+Shift+S, щоб увімкнути або вимкнути темний режим для відкритого сайту.
· Увімкніть «Застосовувати до всіх сайтів», щоб затемнити все, крім сайтів, на яких ви його вимкнули.

■ Два способи затемнення
· Динамічний режим аналізує кожен колір на сторінці й замінює його темним кольором відповідно до ролі: фон, текст чи рамка. Рекомендовано для більшості сайтів.
· Режим фільтра інвертує всю сторінку. Використовуйте його на сайтах, де динамічний режим виглядає неправильно.

■ Налаштування для кожного сайту
· Яскравість, контрастність, сепія й відтінки сірого зберігаються окремо для кожного сайту.
· Сайти, які вже темні, розпізнаються й залишаються без змін.
· За бажання Dusk може враховувати налаштування темного режиму в системі.

■ Без білих спалахів
Темний фон з’являється ще до того, як сторінка відобразиться, тож нові сторінки не спалахують білим.

■ Конфіденційність
Налаштування зберігаються лише в цьому браузері (chrome.storage.local). Жодні дані про ваш перегляд чи вміст сторінок нікуди не надсилаються, аналітики й реклами немає.

Комбінації клавіш можна змінити на сторінці chrome://extensions/shortcuts.
```

**Italiano (it)**

```
Un tema scuro che riposa la vista, su qualsiasi sito.

■ Attiva o disattiva, sito per sito
· Fai clic sull'icona nella barra degli strumenti per aprire il pannello delle impostazioni in alto a destra nella pagina.
· Premi Ctrl+Maiusc+S per attivare o disattivare la modalità scura sul sito in cui ti trovi.
· Attiva «applica a tutti i siti» per scurire tutto tranne i siti che hai disattivato.

■ Due modi per scurire le pagine
· La modalità dinamica analizza ogni colore della pagina e lo sostituisce con un colore scuro adatto al suo ruolo: sfondo, testo o bordo. Consigliata per la maggior parte dei siti.
· La modalità filtro inverte l'intera pagina. Usala sui siti in cui la modalità dinamica non rende bene.

■ Regola ogni sito
· Luminosità, contrasto, seppia e scala di grigi vengono salvati per ogni sito.
· I siti già scuri vengono rilevati e lasciati com'erano.
· Se vuoi, puoi seguire l'impostazione della modalità scura del sistema.

■ Niente lampi bianchi
Uno sfondo scuro viene steso prima che la pagina venga disegnata, così le nuove pagine non lampeggiano di bianco.

■ Privacy
Le impostazioni vengono salvate solo in questo browser (chrome.storage.local). Nessuna informazione sulla tua navigazione o sui contenuti delle pagine viene inviata altrove, e non ci sono statistiche né pubblicità.

Puoi modificare le scorciatoie in chrome://extensions/shortcuts.
```

**Bahasa Indonesia (id)**

```
Ubah situs web apa pun menjadi tema gelap yang nyaman di mata.

■ Aktif atau nonaktif, situs demi situs
· Klik ikon di toolbar untuk membuka panel setelan di kanan atas halaman.
· Tekan Ctrl+Shift+S untuk mengaktifkan atau menonaktifkan mode gelap di situs yang sedang Anda buka.
· Aktifkan “terapkan ke semua situs” untuk menggelapkan semua situs, kecuali situs yang telah Anda nonaktifkan.

■ Dua cara menggelapkan halaman
· Mode dinamis menganalisis setiap warna di halaman dan menggantinya dengan warna gelap yang sesuai perannya: latar belakang, teks, atau garis tepi. Disarankan untuk sebagian besar situs.
· Mode filter membalik warna seluruh halaman. Gunakan di situs yang tampilannya kurang pas dengan mode dinamis.

■ Atur setiap situs
· Kecerahan, kontras, sepia, dan skala abu-abu disimpan per situs.
· Situs yang sudah gelap dikenali dan dibiarkan apa adanya.
· Opsional: ikuti setelan mode gelap sistem Anda.

■ Tanpa kilatan putih
Latar gelap dipasang sebelum halaman ditampilkan, jadi halaman baru tidak berkedip putih.

■ Privasi
Setelan hanya disimpan di browser ini (chrome.storage.local). Tidak ada data penjelajahan atau konten halaman yang dikirim ke mana pun, dan tidak ada analitik maupun iklan.

Anda dapat mengubah pintasan di chrome://extensions/shortcuts.
```

**日本語 (ja)**

```
どんなサイトも目にやさしいダークテーマに変えます。

■ サイトごとにオン/オフ
· ツールバーのアイコンを押すと、ページの右上に設定画面が開きます。
· Ctrl+Shift+S で、いま見ているサイトだけをすぐにオン/オフできます。
· 「すべてのサイトに適用」をオンにすると、個別にオフにしたサイト以外をすべて暗くします。

■ 2つの方式
· ダイナミックモード: ページの色を一つずつ分析し、背景・文字・枠線などの役割に合った暗い色に変えます。ほとんどのサイトにおすすめです。
· フィルターモード: ページ全体を反転します。ダイナミックモードで不自然なサイトに使います。

■ サイトごとに調整
· 明るさ・コントラスト・セピア・グレースケールをサイトごとに保存します。
· もともと暗いサイトは検出してそのままにします。
· システムのダークモードに合わせて自動でオン/オフできます。

■ 白いちらつきを防止
ページが描画される前に暗い背景を敷くので、新しいページを開いても白く光りません。

■ プライバシー
設定はこのブラウザ内（chrome.storage.local）にのみ保存します。閲覧履歴やページの内容をどこにも送信せず、分析・広告ツールも入っていません。

ショートカットは chrome://extensions/shortcuts で変更できます。
```

**繁體中文 (zh_TW)**

```
把任何網站變成護眼的深色主題。

■ 依網站開關
· 點選工具列圖示，設定面板會出現在頁面右上角。
· 按 Ctrl+Shift+S 可立即為目前網站開啟或關閉。
· 開啟「套用到所有網站」後，除了個別關閉的網站，其餘網站都會變暗。

■ 兩種方式
· 動態模式：逐一分析頁面顏色，依背景、文字、框線等用途換成合適的深色。建議大多數網站使用。
· 濾鏡模式：反轉整個頁面。適用於動態模式效果不理想的網站。

■ 依網站個別調整
· 亮度、對比、懷舊、灰階依網站分別儲存。
· 自動辨識原本就是深色的網站，維持不變。
· 可跟隨系統深色模式自動開關。

■ 不會白畫面閃爍
在頁面繪製之前先鋪上深色背景，開啟新頁面時不會閃白。

■ 隱私
設定只儲存在這個瀏覽器中（chrome.storage.local）。不會把瀏覽紀錄或頁面內容傳送到任何地方，也沒有任何分析或廣告工具。

可在 chrome://extensions/shortcuts 變更快速鍵。
```

**简体中文 (zh_CN)**

```
把任何网站变成护眼的深色主题。

■ 按网站开关
· 点击工具栏图标，设置面板会出现在页面右上角。
· 按 Ctrl+Shift+S 可立即为当前网站开启或关闭。
· 开启"应用到所有网站"后，除了单独关闭的网站，其余网站都会变暗。

■ 两种方式
· 动态模式：逐一分析页面颜色，按背景、文字、边框等用途换成合适的深色。推荐大多数网站使用。
· 滤镜模式：反转整个页面。适用于动态模式效果不理想的网站。

■ 按网站单独调节
· 亮度、对比度、复古、灰度按网站分别保存。
· 自动识别原本就是深色的网站，保持不变。
· 可跟随系统深色模式自动开关。

■ 防止白屏闪烁
在页面绘制之前先铺上深色背景，打开新页面时不会闪白。

■ 隐私
设置只保存在本浏览器中（chrome.storage.local）。不会把浏览记录或页面内容发送到任何地方，也没有任何分析或广告工具。

可在 chrome://extensions/shortcuts 中修改快捷键。
```

**Türkçe (tr)**

```
Her web sitesini göz yormayan koyu bir temaya çevirir.

■ Site site açın veya kapatın
· Sayfanın sağ üstünde ayarlar panelini açmak için araç çubuğundaki simgeyi tıklayın.
· Bulunduğunuz sitede koyu modu açmak veya kapatmak için Ctrl+Shift+S tuşlarına basın.
· Kapattığınız siteler dışında her şeyi koyulaştırmak için “tüm sitelere uygula” seçeneğini açın.

■ Koyulaştırmanın iki yolu
· Dinamik mod sayfadaki her rengi analiz eder ve rolüne uygun koyu bir renkle değiştirir: arka plan, metin veya kenarlık. Çoğu site için önerilir.
· Filtre modu tüm sayfanın renklerini tersine çevirir. Dinamik modun iyi görünmediği sitelerde kullanın.

■ Her siteyi ayrı ayarlayın
· Parlaklık, kontrast, sepya ve gri tonlama site başına kaydedilir.
· Zaten koyu olan siteler algılanır ve olduğu gibi bırakılır.
· İsteğe bağlı olarak sisteminizin koyu mod ayarını takip edebilir.

■ Beyaz parlama yok
Sayfa çizilmeden önce koyu bir arka plan yerleştirilir; böylece yeni sayfalar açılırken beyaz parlama olmaz.

■ Gizlilik
Ayarlar yalnızca bu tarayıcıda saklanır (chrome.storage.local). Gezinmeniz veya sayfa içerikleri hakkında hiçbir bilgi hiçbir yere gönderilmez; analiz aracı veya reklam da yoktur.

Kısayolları chrome://extensions/shortcuts adresinden değiştirebilirsiniz.
```

**Português – Brasil (pt_BR)**

```
Deixa qualquer site com um tema escuro confortável para os olhos.

■ Site a site
· Clique no ícone da barra de ferramentas para abrir o painel de configurações no canto superior direito da página.
· Pressione Ctrl+Shift+S para ligar ou desligar o modo escuro no site atual.
· Ative "aplicar a todos os sites" para escurecer tudo, menos os sites que você desligou.

■ Dois jeitos de escurecer
· O modo dinâmico analisa cada cor da página e a troca por uma cor escura de acordo com a função: fundo, texto ou borda. Recomendado para a maioria dos sites.
· O modo filtro inverte a página inteira. Use nos sites em que o modo dinâmico não ficar bom.

■ Ajuste cada site
· Brilho, contraste, sépia e escala de cinza ficam salvos por site.
· Sites que já são escuros são detectados e mantidos como estão.
· Opcionalmente, siga o modo escuro do sistema.

■ Sem clarão branco
Um fundo escuro é aplicado antes de a página ser desenhada, então páginas novas não piscam em branco.

■ Privacidade
As configurações ficam salvas só neste navegador (chrome.storage.local). Nada sobre sua navegação ou o conteúdo das páginas é enviado, e não há análises nem anúncios.

Você pode mudar os atalhos em chrome://extensions/shortcuts.
```

**Português – Portugal (pt_PT)**

```
Aplica a qualquer site um tema escuro confortável para os olhos.

■ Ativar ou desativar, site a site
· Clique no ícone da barra de ferramentas para abrir o painel de definições no canto superior direito da página.
· Prima Ctrl+Shift+S para ativar ou desativar o modo escuro no site em que se encontra.
· Ative «aplicar a todos os sites» para escurecer tudo, exceto os sites que desativou.

■ Duas formas de escurecer
· O modo dinâmico analisa cada cor da página e substitui-a por uma cor escura adequada à sua função: fundo, texto ou contorno. Recomendado para a maioria dos sites.
· O modo filtro inverte a página inteira. Utilize-o nos sites em que o modo dinâmico não fica bem.

■ Ajuste cada site
· O brilho, o contraste, o sépia e a escala de cinzentos são guardados por site.
· Os sites que já são escuros são detetados e mantidos como estão.
· Opcionalmente, pode seguir a definição de modo escuro do sistema.

■ Sem clarão branco
É aplicado um fundo escuro antes de a página ser desenhada, para que as novas páginas não pisquem a branco.

■ Privacidade
As definições são guardadas apenas neste navegador (chrome.storage.local). Nada sobre a sua navegação ou o conteúdo das páginas é enviado, e não há estatísticas nem anúncios.

Pode alterar os atalhos em chrome://extensions/shortcuts.
```

**Polski (pl)**

```
Zmienia każdą witrynę w ciemny motyw przyjazny dla oczu.

■ Włączaj i wyłączaj osobno dla każdej witryny
· Kliknij ikonę na pasku narzędzi, aby otworzyć panel ustawień w prawym górnym rogu strony.
· Naciśnij Ctrl+Shift+S, aby włączyć lub wyłączyć tryb ciemny na bieżącej witrynie.
· Włącz „Stosuj do wszystkich witryn”, aby przyciemnić wszystko oprócz witryn, na których go wyłączono.

■ Dwa sposoby na ciemny motyw
· Tryb dynamiczny analizuje każdy kolor na stronie i zastępuje go ciemnym kolorem pasującym do jego roli: tła, tekstu lub obramowania. Zalecany dla większości witryn.
· Tryb filtra odwraca kolory całej strony. Używaj go na witrynach, na których tryb dynamiczny nie wygląda dobrze.

■ Ustawienia dla każdej witryny
· Jasność, kontrast, sepia i skala szarości są zapisywane osobno dla każdej witryny.
· Witryny, które już są ciemne, są wykrywane i pozostawiane bez zmian.
· Opcjonalnie Dusk może działać zgodnie z ustawieniem trybu ciemnego w systemie.

■ Bez białego błysku
Ciemne tło pojawia się, zanim strona zostanie wyświetlona, więc nowe strony nie błyskają na biało.

■ Prywatność
Ustawienia są przechowywane tylko w tej przeglądarce (chrome.storage.local). Żadne informacje o przeglądaniu ani o zawartości stron nie są nigdzie wysyłane, nie ma też analityki ani reklam.

Skróty klawiszowe możesz zmienić na stronie chrome://extensions/shortcuts.
```

**Français (fr)**

```
Passe n'importe quel site en thème sombre reposant pour les yeux.

■ Site par site
· Cliquez sur l'icône de la barre d'outils pour ouvrir le panneau de réglages en haut à droite de la page.
· Appuyez sur Ctrl+Maj+S pour activer ou désactiver le mode sombre sur le site actuel.
· Activez « appliquer à tous les sites » pour tout assombrir, sauf les sites que vous avez désactivés.

■ Deux façons d'assombrir
· Le mode dynamique analyse chaque couleur de la page et la remplace par une couleur sombre adaptée à son rôle : fond, texte ou bordure. Recommandé pour la plupart des sites.
· Le mode filtre inverse toute la page. Utilisez-le sur les sites où le mode dynamique rend mal.

■ Réglages par site
· La luminosité, le contraste, le sépia et les niveaux de gris sont enregistrés pour chaque site.
· Les sites déjà sombres sont détectés et laissés tels quels.
· Option : suivre le mode sombre de votre système.

■ Pas de flash blanc
Un fond sombre est posé avant l'affichage de la page : les nouvelles pages ne clignotent pas en blanc.

■ Confidentialité
Les réglages sont enregistrés uniquement dans ce navigateur (chrome.storage.local). Rien sur votre navigation ni sur le contenu des pages n'est envoyé, et il n'y a ni statistiques ni publicité.

Vous pouvez modifier les raccourcis dans chrome://extensions/shortcuts.
```

**한국어 (ko)**

```
어떤 사이트든 눈이 편한 다크 테마로 바꿔 줍니다.

■ 사이트별로 켜고 끄기
· 툴바 아이콘을 누르면 페이지 오른쪽 위에 설정 화면이 뜹니다.
· Ctrl+Shift+S 로 지금 보는 사이트만 바로 켜고 끕니다.
· "모든 사이트에 적용"을 켜면 따로 끈 사이트만 빼고 모두 어둡게 바꿉니다.

■ 두 가지 방식
· 동적 모드: 페이지의 색을 하나하나 분석해 배경·글자·테두리 역할에 맞는 어두운 색으로 바꿉니다. 대부분의 사이트에 권장합니다.
· 필터 모드: 페이지 전체를 반전합니다. 동적 모드가 어색한 사이트에 씁니다.

■ 사이트마다 따로 조절
· 밝기·대비·세피아·흑백을 사이트별로 저장합니다.
· 원래 어두운 사이트는 감지해서 그대로 둡니다.
· 시스템 다크 모드를 따라 자동으로 켜고 끌 수 있습니다.

■ 흰 화면 깜빡임 방지
페이지가 그려지기 전에 어두운 바탕을 먼저 깔아, 새 페이지를 열 때 하얗게 번쩍이지 않습니다.

■ 개인정보
설정은 이 브라우저 안(chrome.storage.local)에만 저장합니다. 방문 기록이나 페이지 내용을 어디로도 보내지 않으며, 분석·광고 도구를 넣지 않았습니다.

단축키는 chrome://extensions/shortcuts 에서 바꿀 수 있습니다.
```

### 개인정보 보호 탭

**단일 목적**

```
Shows web pages in a dark theme on the sites the user chooses.
```

**권한 사유**

| 권한 | 넣을 문장 |
|---|---|
| `storage` | Stores, in this browser only, the list of sites where the user turned dark mode on or off and per-site brightness/contrast settings. |
| `scripting` | Registers a dark background CSS only for the sites the user enabled, so pages don't flash white before the theme applies, and applies the theme to tabs that were already open when the extension was installed. |
| `sidePanel` | On pages where the extension cannot show its settings panel inside the page (chrome:// pages, the Web Store), the settings open in the side panel instead. |
| 호스트 권한 `<all_urls>` | To darken whatever site the user opens, the content script must run on all sites. It also re-fetches, without cookies, stylesheets the page loads from other domains so their colors can be converted. Page content is never stored or sent anywhere. |

뜻 (한국어)
- `storage`: 다크 모드를 켠 사이트 목록과 사이트별 밝기·대비를 이 브라우저 안에만 저장
- `scripting`: 켠 사이트에만 깜빡임 방지 CSS 등록, 설치 직후 이미 열린 탭에 적용
- `sidePanel`: 페이지 안에 설정 화면을 못 띄우는 곳(chrome://, 웹 스토어)에서는 사이드 패널로 연다
- `<all_urls>`: 어느 사이트든 어둡게 하려면 모든 사이트에 들어가야 하고, 다른 도메인 CSS 를 쿠키 없이 다시 받아 색을 바꾼다. 페이지 내용은 저장·전송하지 않는다

**원격 코드**: "아니요, 원격 코드를 사용하지 않습니다". 모든 스크립트는 패키지 안에 들어 있다. 다른 사이트에서 가져오는 것은 색을 바꿀 CSS 텍스트뿐이고, 실행하지 않는다.

**데이터 사용**
- 수집하는 데이터 종류: 하나도 체크하지 않는다. 사이트 이름 목록은 기기 안에만 저장하고 밖으로 보내지 않으므로 수집에 해당하지 않는다
- 아래 세 가지 확인란은 모두 체크한다
  - 승인된 사용 사례 외의 목적으로 사용자 데이터를 제3자에게 판매하거나 전송하지 않음
  - 단일 목적과 관련 없는 목적으로 사용자 데이터를 사용하거나 전송하지 않음
  - 신용도 판단 또는 대출 목적으로 사용자 데이터를 사용하거나 전송하지 않음

**개인정보처리방침 URL** (한국어·영어가 한 문서에 있다)

```
https://github.com/joelweon/chrome-extension/blob/main/docs/privacy/dusk.md
```

---

## Inkline

- **카테고리**: 생산성(도구)

### 설명

**English (en)**

```
Pull out a pen or highlighter on any web page with a single shortcut.

■ Ready when you are
· Press Ctrl+Shift+X or click the toolbar icon to show the toolbar on the page. Press it again to close.
· 1 pen, 2 highlighter, 3 eraser, 4 rectangle, 5 ellipse, 6 arrow, 7 text. Q, W, E and R switch colors.

■ Straight underlines
· Hold Shift, or draw with the right mouse button, and even a shaky stroke becomes a straight line.
· The highlighter never hides the text: words show through on both light and dark pages.

■ Boxes, circles, arrows and notes
· Drag to draw a rectangle, ellipse or arrow. Hold Shift or the right button for a square, a circle or 45° angles.
· With the text tool, click anywhere and type a note. Enter finishes, Shift+Enter starts a new line.

■ Lines that stay with the page
Lines follow the text as you scroll the page or a panel inside it. Ctrl+Z undoes, and the trash button clears everything.
(On some sites, lines and notes may not follow.)

■ Only the access it needs
It runs only on the tab you click (activeTab). It doesn't ask for access to all sites and isn't present on any page until you call it.

■ Privacy
Only your last tool and color are remembered, in this browser. Your lines and page content are never stored or sent anywhere.

You can change the shortcut at chrome://extensions/shortcuts.
```

**Nederlands (nl)**

```
Pak op elke webpagina een pen of markeerstift met één sneltoets.

■ Altijd bij de hand
· Druk op Ctrl+Shift+X of klik op het pictogram in de werkbalk om de balk op de pagina te tonen. Druk nog een keer om hem te sluiten.
· 1 pen, 2 markeerstift, 3 gum, 4 rechthoek, 5 ellips, 6 pijl, 7 tekst. Met Q, W, E en R wissel je van kleur.

■ Rechte onderstrepingen
· Houd Shift ingedrukt of teken met de rechtermuisknop, en zelfs een bibberige streep wordt een rechte lijn.
· De markeerstift bedekt de tekst nooit: woorden blijven zichtbaar op lichte én donkere pagina's.

■ Kaders, cirkels, pijlen en notities
· Sleep om een rechthoek, ellips of pijl te tekenen. Houd Shift of de rechtermuisknop ingedrukt voor een vierkant, een cirkel of stappen van 45°.
· Klik met het tekstgereedschap ergens en typ een notitie. Enter rondt af, Shift+Enter begint een nieuwe regel.

■ Lijnen die bij de pagina blijven
Lijnen volgen de tekst als je door de pagina of door een paneel daarin scrolt. Ctrl+Z maakt ongedaan en de prullenbakknop wist alles.
(Op sommige sites volgen lijnen en notities mogelijk niet.)

■ Alleen de toegang die nodig is
Werkt alleen op het tabblad waarop je klikt (activeTab). Vraagt geen toegang tot alle sites en is op geen enkele pagina aanwezig totdat je het oproept.

■ Privacy
Alleen je laatste gereedschap en kleur worden onthouden, in deze browser. Je lijnen en de pagina-inhoud worden nooit opgeslagen of verstuurd.

Je kunt de sneltoets wijzigen via chrome://extensions/shortcuts.
```

**Deutsch (de)**

```
Hol dir auf jeder Webseite mit einem Tastenkürzel Stift oder Textmarker.

■ Sofort bereit
· Drücke Strg+Umschalt+X oder klicke auf das Symbol in der Symbolleiste, um die Werkzeugleiste auf der Seite einzublenden. Erneut drücken schließt sie.
· 1 Stift, 2 Textmarker, 3 Radierer, 4 Rechteck, 5 Ellipse, 6 Pfeil, 7 Text. Q, W, E und R wechseln die Farbe.

■ Gerade Unterstreichungen
· Halte die Umschalttaste oder zeichne mit der rechten Maustaste, dann wird selbst ein zittriger Strich zur geraden Linie.
· Der Textmarker verdeckt nie den Text: Wörter bleiben auf hellen und dunklen Seiten sichtbar.

■ Rahmen, Kreise, Pfeile und Notizen
· Ziehe, um ein Rechteck, eine Ellipse oder einen Pfeil zu zeichnen. Halte die Umschalttaste oder die rechte Maustaste für ein Quadrat, einen Kreis oder 45°-Schritte.
· Klicke mit dem Textwerkzeug irgendwohin und tippe eine Notiz. Eingabe beendet, Umschalt+Eingabe beginnt eine neue Zeile.

■ Linien, die bei der Seite bleiben
Linien folgen dem Text, wenn du die Seite oder einen Bereich darin scrollst. Strg+Z macht rückgängig, der Papierkorb löscht alles.
(Auf manchen Websites folgen Linien und Notizen eventuell nicht.)

■ Nur der nötige Zugriff
Läuft nur in dem Tab, in dem du klickst (activeTab). Kein Zugriff auf alle Websites, und auf keiner Seite aktiv, bis du es aufrufst.

■ Datenschutz
Nur dein letztes Werkzeug und deine letzte Farbe werden in diesem Browser gespeichert. Deine Linien und Seiteninhalte werden nie gespeichert oder gesendet.

Das Tastenkürzel änderst du unter chrome://extensions/shortcuts.
```

**Русский (ru)**

```
Ручка или маркер на любой веб-странице — по одному сочетанию клавиш.

■ Всегда под рукой
· Нажмите Ctrl+Shift+X или значок на панели инструментов браузера, чтобы показать на странице панель Inkline. Повторное нажатие закрывает её.
· 1 — ручка, 2 — маркер, 3 — ластик, 4 — прямоугольник, 5 — эллипс, 6 — стрелка, 7 — текст. Клавиши Q, W, E и R меняют цвет.

■ Ровные подчёркивания
· Удерживайте Shift или рисуйте правой кнопкой мыши — и даже неровный штрих станет прямой линией.
· Маркер никогда не скрывает текст: слова видны и на светлых, и на тёмных страницах.

■ Рамки, круги, стрелки и заметки
· Потяните мышью, чтобы нарисовать прямоугольник, эллипс или стрелку. Удерживайте Shift или правую кнопку мыши, чтобы получить квадрат, круг или шаг 45°.
· Выберите инструмент «Текст», нажмите в любом месте и напишите заметку. Enter завершает ввод, Shift+Enter — новая строка.

■ Линии остаются на странице
Линии движутся вместе с текстом при прокрутке — и всей страницы, и панели внутри неё. Ctrl+Z отменяет действие, а кнопка с корзиной стирает всё.
(На некоторых сайтах линии и заметки могут не двигаться вместе с текстом.)

■ Только необходимый доступ
Расширение работает только во вкладке, где вы нажали его значок (activeTab). Оно не запрашивает доступ ко всем сайтам и не появляется ни на одной странице, пока вы его не вызовете.

■ Конфиденциальность
В этом браузере запоминаются только последние выбранные инструмент и цвет. Ваши линии и содержимое страниц никогда не сохраняются и никуда не отправляются.

Быструю клавишу можно изменить на странице chrome://extensions/shortcuts.
```

**Tiếng Việt (vi)**

```
Chỉ một phím tắt là có ngay bút hoặc bút dạ quang trên mọi trang web.

■ Sẵn sàng khi bạn cần
· Nhấn Ctrl+Shift+X hoặc nhấp vào biểu tượng trên thanh công cụ để hiện thanh công cụ vẽ trên trang. Nhấn lần nữa để đóng.
· 1 là bút, 2 là bút dạ quang, 3 là tẩy, 4 là hình chữ nhật, 5 là hình elip, 6 là mũi tên, 7 là văn bản. Q, W, E và R để đổi màu.

■ Gạch chân thẳng tắp
· Giữ Shift hoặc vẽ bằng nút chuột phải, nét tay run đến mấy cũng thành đường thẳng.
· Bút dạ quang không bao giờ che chữ: chữ vẫn hiện rõ trên cả trang sáng lẫn trang tối.

■ Khung, hình tròn, mũi tên và ghi chú
· Kéo chuột để vẽ hình chữ nhật, hình elip hoặc mũi tên. Giữ Shift hoặc nút chuột phải để vẽ hình vuông, hình tròn hoặc bắt theo từng góc 45°.
· Với công cụ văn bản, nhấp vào bất kỳ đâu rồi gõ ghi chú. Enter để hoàn tất, Shift+Enter để xuống dòng.

■ Nét vẽ bám theo trang
Nét vẽ đi theo văn bản khi bạn cuộn, dù là cả trang hay một khung bên trong. Ctrl+Z để hoàn tác, nút thùng rác để xóa tất cả.
(Trên một số trang, nét vẽ và ghi chú có thể không đi theo.)

■ Chỉ dùng quyền cần thiết
Chỉ chạy trên thẻ bạn nhấp (activeTab). Không xin quyền truy cập mọi trang web và không có mặt trên trang nào cho đến khi bạn gọi.

■ Quyền riêng tư
Chỉ công cụ và màu bạn dùng gần nhất được ghi nhớ, trong trình duyệt này. Nét vẽ và nội dung trang của bạn không bao giờ được lưu hay gửi đi đâu cả.

Bạn có thể thay đổi phím tắt tại chrome://extensions/shortcuts.
```

**Español (es)**

```
Saca un bolígrafo o un resaltador en cualquier página web con un solo atajo.

■ Listo cuando lo necesitas
· Pulsa Ctrl+Shift+X o haz clic en el icono de la barra de herramientas para mostrar la barra en la página. Púlsalo otra vez para cerrarla.
· 1 bolígrafo, 2 resaltador, 3 borrador, 4 rectángulo, 5 elipse, 6 flecha, 7 texto. Q, W, E y R cambian el color.

■ Subrayados rectos
· Mantén Mayús o dibuja con el botón derecho del ratón, y hasta un trazo tembloroso se convierte en una línea recta.
· El resaltador nunca tapa el texto: las palabras se ven tanto en páginas claras como oscuras.

■ Recuadros, círculos, flechas y notas
· Arrastra para dibujar un rectángulo, una elipse o una flecha. Mantén Mayús o el botón derecho para un cuadrado, un círculo o ángulos de 45°.
· Con la herramienta de texto, haz clic en cualquier parte y escribe una nota. Intro termina y Mayús+Intro añade una línea nueva.

■ Líneas que siguen a la página
Las líneas siguen al texto al desplazar la página o un panel dentro de ella. Ctrl+Z deshace y el botón de la papelera lo borra todo.
(En algunos sitios, es posible que las líneas y las notas no sigan al texto.)

■ Solo el acceso necesario
Solo actúa en la pestaña en la que haces clic (activeTab). No pide acceso a todos los sitios y no está en ninguna página hasta que lo llamas.

■ Privacidad
Solo se recuerdan tu última herramienta y color, en este navegador. Tus líneas y el contenido de las páginas nunca se guardan ni se envían.

Puedes cambiar el atajo en chrome://extensions/shortcuts.
```

**Українська (uk)**

```
Ручка або маркер на будь-якій веб-сторінці — однією комбінацією клавіш.

■ Завжди напоготові
· Натисніть Ctrl+Shift+X або значок на панелі інструментів браузера, щоб показати на сторінці панель Inkline. Повторне натискання закриває її.
· 1 — ручка, 2 — маркер, 3 — гумка, 4 — прямокутник, 5 — еліпс, 6 — стрілка, 7 — текст. Клавіші Q, W, E і R змінюють колір.

■ Рівні підкреслення
· Утримуйте Shift або малюйте правою кнопкою миші — і навіть тремтливий штрих стане прямою лінією.
· Маркер ніколи не закриває текст: слова видно і на світлих, і на темних сторінках.

■ Рамки, кола, стрілки й нотатки
· Потягніть мишею, щоб намалювати прямокутник, еліпс або стрілку. Утримуйте Shift або праву кнопку миші, щоб отримати квадрат, коло або крок 45°.
· Виберіть інструмент «Текст», натисніть будь-де й напишіть нотатку. Enter завершує введення, Shift+Enter — новий рядок.

■ Лінії залишаються на сторінці
Лінії рухаються разом із текстом під час прокручування — і всієї сторінки, і панелі всередині неї. Ctrl+Z скасовує дію, а кнопка з кошиком стирає все.
(На деяких сайтах лінії й нотатки можуть не рухатися разом із текстом.)

■ Лише потрібний доступ
Розширення працює лише у вкладці, де ви натиснули його значок (activeTab). Воно не запитує доступу до всіх сайтів і не з’являється на жодній сторінці, доки ви його не викличете.

■ Конфіденційність
У цьому браузері запам’ятовуються лише останні вибрані інструмент і колір. Ваші лінії та вміст сторінок ніколи не зберігаються й нікуди не надсилаються.

Комбінацію клавіш можна змінити на сторінці chrome://extensions/shortcuts.
```

**Italiano (it)**

```
Tira fuori una penna o un evidenziatore su qualsiasi pagina web con una sola scorciatoia.

■ Pronto quando vuoi
· Premi Ctrl+Maiusc+X o fai clic sull'icona nella barra degli strumenti per mostrare la barra sulla pagina. Premi di nuovo per chiuderla.
· 1 penna, 2 evidenziatore, 3 gomma, 4 rettangolo, 5 ellisse, 6 freccia, 7 testo. Q, W, E e R cambiano colore.

■ Sottolineature dritte
· Tieni premuto Maiusc o disegna con il pulsante destro del mouse: anche un tratto tremolante diventa una linea retta.
· L'evidenziatore non copre mai il testo: le parole restano leggibili sia sulle pagine chiare sia su quelle scure.

■ Riquadri, cerchi, frecce e note
· Trascina per disegnare un rettangolo, un'ellisse o una freccia. Tieni premuto Maiusc o il pulsante destro per un quadrato, un cerchio o angoli di 45°.
· Con lo strumento testo, fai clic in un punto qualsiasi e scrivi una nota. Invio termina, Maiusc+Invio va a capo.

■ Linee che seguono la pagina
Le linee seguono il testo mentre scorri la pagina o un pannello al suo interno. Ctrl+Z annulla e il pulsante del cestino cancella tutto.
(Su alcuni siti, linee e note potrebbero non seguire il testo.)

■ Solo l'accesso necessario
Funziona solo nella scheda in cui fai clic (activeTab). Non chiede l'accesso a tutti i siti e non è presente su nessuna pagina finché non lo richiami.

■ Privacy
Vengono ricordati solo l'ultimo strumento e l'ultimo colore, in questo browser. Le tue linee e i contenuti delle pagine non vengono mai salvati né inviati.

Puoi modificare la scorciatoia in chrome://extensions/shortcuts.
```

**Bahasa Indonesia (id)**

```
Keluarkan pena atau stabilo di halaman web mana pun hanya dengan satu pintasan.

■ Siap kapan saja
· Tekan Ctrl+Shift+X atau klik ikon di toolbar untuk menampilkan bilah alat di halaman. Tekan sekali lagi untuk menutupnya.
· 1 pena, 2 stabilo, 3 penghapus, 4 persegi panjang, 5 elips, 6 panah, 7 teks. Q, W, E, dan R untuk mengganti warna.

■ Garis bawah yang lurus
· Tahan Shift, atau gambar dengan tombol kanan mouse, dan goresan yang goyah pun menjadi garis lurus.
· Stabilo tidak pernah menutupi teks: kata-kata tetap terlihat di halaman terang maupun gelap.

■ Kotak, lingkaran, panah, dan catatan
· Seret untuk menggambar persegi panjang, elips, atau panah. Tahan Shift atau tombol kanan untuk persegi, lingkaran, atau sudut kelipatan 45°.
· Dengan alat teks, klik di mana saja lalu ketik catatan. Enter untuk selesai, Shift+Enter untuk baris baru.

■ Garis yang tetap menempel di halaman
Garis mengikuti teks saat Anda menggulir, baik seluruh halaman maupun panel di dalamnya. Ctrl+Z untuk mengurungkan, dan tombol tempat sampah untuk menghapus semuanya.
(Di beberapa situs, garis dan catatan mungkin tidak ikut bergerak.)

■ Hanya akses yang diperlukan
Hanya berjalan di tab yang Anda klik (activeTab). Tidak meminta akses ke semua situs dan tidak ada di halaman mana pun sampai Anda memanggilnya.

■ Privasi
Hanya alat dan warna terakhir Anda yang diingat, di browser ini. Garis dan konten halaman Anda tidak pernah disimpan atau dikirim ke mana pun.

Anda dapat mengubah pintasan di chrome://extensions/shortcuts.
```

**日本語 (ja)**

```
ショートカット一つで、どの Web ページでもペン・蛍光ペンを取り出して線を引けます。

■ すぐに使える
· Ctrl+Shift+X またはツールバーのアイコンを押すと、ページ上にツールバーが表示されます。もう一度押すと閉じます。
· 1 ペン、2 蛍光ペン、3 消しゴム、4 四角形、5 楕円、6 矢印、7 テキスト。Q・W・E・R で色を変えます。

■ まっすぐな下線
· Shift を押しながら、またはマウスの右ボタンで引くと、手がぶれてもまっすぐな線になります。
· 蛍光ペンは文字を隠しません。明るいページでも暗いページでも文字が透けて見えます。

■ 四角・丸・矢印・メモ
· ドラッグで四角形・楕円・矢印を描けます。Shift か右ボタンを押したまま引くと、正方形・正円・45° 単位の矢印になります。
· テキストツールでクリックした所にメモを書けます。Enter で確定、Shift+Enter で改行します。

■ ページと一緒に動く線
引いた線は、ページ全体でもページ内の領域でも、スクロールすると文字についていきます。Ctrl+Z で元に戻し、ゴミ箱ボタンですべて消せます。
（一部のサイトでは、線やメモがついていかないことがあります。）

■ 必要な権限だけ
押したタブでのみ動作します（activeTab）。すべてのサイトへのアクセス権限は求めず、普段はどのページにも入っていません。

■ プライバシー
最後に選んだツールと色だけをこのブラウザ内に記憶します。引いた線やページの内容は保存も送信もしません。

ショートカットは chrome://extensions/shortcuts で変更できます。
```

**繁體中文 (zh_TW)**

```
一個快速鍵，就能在任何網頁上拿出畫筆或螢光筆畫線。

■ 隨叫隨用
· 按 Ctrl+Shift+X 或點選工具列圖示，頁面上會出現工具列。再按一次即可關閉。
· 1 畫筆，2 螢光筆，3 橡皮擦，4 矩形，5 橢圓，6 箭頭，7 文字。按 Q、W、E、R 切換顏色。

■ 筆直的底線
· 按住 Shift 或用滑鼠右鍵拖曳，手抖也能畫出筆直的線。
· 螢光筆不會遮住文字，無論淺色還是深色頁面，文字都清晰可見。

■ 方框、圓圈、箭頭與註記
· 拖曳即可畫出矩形、橢圓或箭頭。按住 Shift 或用右鍵拖曳，可畫正方形、正圓或以 45° 為單位的箭頭。
· 用文字工具在任意處點一下，就能輸入註記。Enter 完成，Shift+Enter 換行。

■ 跟著頁面移動的線
無論捲動整個頁面還是頁面內的區域，畫好的線都會跟著文字移動。按 Ctrl+Z 復原，點垃圾桶按鈕全部清除。
（在部分網站上，線和註記可能不會跟著移動。）

■ 只要必要的權限
只在你點選的分頁中執行（activeTab）。不需要存取所有網站的權限，平時不會進入任何頁面。

■ 隱私
只在這個瀏覽器中記住你最後選擇的工具和顏色。畫的線和頁面內容不會被儲存或傳送。

可在 chrome://extensions/shortcuts 變更快速鍵。
```

**简体中文 (zh_CN)**

```
一个快捷键，即可在任何网页上拿出画笔或荧光笔划线。

■ 随用随取
· 按 Ctrl+Shift+X 或点击工具栏图标，页面上会出现工具栏。再按一次即可关闭。
· 1 画笔，2 荧光笔，3 橡皮擦，4 矩形，5 椭圆，6 箭头，7 文字。按 Q、W、E、R 切换颜色。

■ 笔直的下划线
· 按住 Shift 或用鼠标右键拖动，手抖也能画出笔直的线。
· 荧光笔不会遮住文字，无论浅色还是深色页面，文字都清晰可见。

■ 方框、圆圈、箭头和批注
· 拖动即可画出矩形、椭圆或箭头。按住 Shift 或右键拖动，可画正方形、正圆或以 45° 为单位的箭头。
· 用文字工具在任意位置点一下，即可输入批注。Enter 完成，Shift+Enter 换行。

■ 随页面移动的线
无论滚动整个页面还是页面内的区域，画好的线都会跟着文字移动。按 Ctrl+Z 撤销，点垃圾桶按钮全部清除。
（在部分网站上，线和批注可能不会跟着移动。）

■ 只要必要的权限
只在你点击的标签页中运行（activeTab）。不需要访问所有网站的权限，平时不会进入任何页面。

■ 隐私
只在本浏览器中记住你最后选择的工具和颜色。画的线和页面内容不会被保存或发送。

可在 chrome://extensions/shortcuts 中修改快捷键。
```

**Türkçe (tr)**

```
Tek bir kısayolla her web sayfasında kalem ya da vurgulayıcı elinizin altında.

■ İstediğiniz an hazır
· Sayfada araç çubuğunu göstermek için Ctrl+Shift+X tuşlarına basın veya tarayıcı araç çubuğundaki simgeyi tıklayın. Kapatmak için tekrar basın.
· 1 kalem, 2 vurgulayıcı, 3 silgi, 4 dikdörtgen, 5 elips, 6 ok, 7 metin. Q, W, E ve R renkleri değiştirir.

■ Dümdüz alt çizgiler
· Shift tuşunu basılı tutun ya da farenin sağ tuşuyla çizin; titrek bir çizim bile düz bir çizgiye dönüşür.
· Vurgulayıcı metni asla kapatmaz: Sözcükler hem açık hem koyu sayfalarda görünmeye devam eder.

■ Kutular, daireler, oklar ve notlar
· Dikdörtgen, elips veya ok çizmek için sürükleyin. Kare, daire veya 45°'lik açılar için Shift tuşunu ya da sağ fare tuşunu basılı tutun.
· Metin aracıyla herhangi bir yere tıklayıp not yazın. Enter bitirir, Shift+Enter yeni satır açar.

■ Sayfayla birlikte kalan çizgiler
Çizgiler, ister sayfanın tamamını ister içindeki bir paneli kaydırın, metni takip eder. Ctrl+Z geri alır, çöp kutusu düğmesi her şeyi temizler.
(Bazı sitelerde çizgiler ve notlar metni takip etmeyebilir.)

■ Yalnızca gereken erişim
Yalnızca tıkladığınız sekmede çalışır (activeTab). Tüm sitelere erişim istemez ve siz çağırana kadar hiçbir sayfada bulunmaz.

■ Gizlilik
Bu tarayıcıda yalnızca son kullandığınız araç ve renk hatırlanır. Çizgileriniz ve sayfa içerikleriniz asla saklanmaz veya hiçbir yere gönderilmez.

Kısayolu chrome://extensions/shortcuts adresinden değiştirebilirsiniz.
```

**Português – Brasil (pt_BR)**

```
Pegue uma caneta ou um marca-texto em qualquer página da web com um só atalho.

■ Pronto quando você quiser
· Pressione Ctrl+Shift+X ou clique no ícone da barra de ferramentas para mostrar a barra na página. Pressione de novo para fechar.
· 1 caneta, 2 marca-texto, 3 borracha, 4 retângulo, 5 elipse, 6 seta, 7 texto. Q, W, E e R trocam a cor.

■ Sublinhados retos
· Segure Shift ou desenhe com o botão direito do mouse, e até um traço tremido vira uma linha reta.
· O marca-texto nunca esconde o texto: as palavras aparecem em páginas claras e escuras.

■ Caixas, círculos, setas e notas
· Arraste para desenhar um retângulo, uma elipse ou uma seta. Segure Shift ou o botão direito para um quadrado, um círculo ou passos de 45°.
· Com a ferramenta de texto, clique em qualquer lugar e digite uma nota. Enter conclui e Shift+Enter cria uma nova linha.

■ Linhas que acompanham a página
As linhas acompanham o texto quando você rola a página ou um painel dentro dela. Ctrl+Z desfaz e o botão da lixeira apaga tudo.
(Em alguns sites, as linhas e as notas podem não acompanhar.)

■ Só o acesso necessário
Funciona só na aba em que você clica (activeTab). Não pede acesso a todos os sites e não fica em nenhuma página até você chamar.

■ Privacidade
Só a última ferramenta e a última cor são lembradas, neste navegador. Suas linhas e o conteúdo das páginas nunca são salvos nem enviados.

Você pode mudar o atalho em chrome://extensions/shortcuts.
```

**Português – Portugal (pt_PT)**

```
Pegue numa caneta ou num marcador em qualquer página web com um só atalho.

■ Pronto quando precisar
· Prima Ctrl+Shift+X ou clique no ícone da barra de ferramentas para mostrar a barra na página. Prima novamente para fechar.
· 1 caneta, 2 marcador, 3 borracha, 4 retângulo, 5 elipse, 6 seta, 7 texto. Q, W, E e R mudam a cor.

■ Sublinhados retos
· Mantenha premida a tecla Shift ou desenhe com o botão direito do rato e até um traço tremido se torna uma linha reta.
· O marcador nunca tapa o texto: as palavras continuam visíveis em páginas claras e escuras.

■ Caixas, círculos, setas e notas
· Arraste para desenhar um retângulo, uma elipse ou uma seta. Mantenha Shift ou o botão direito premido para um quadrado, um círculo ou ângulos de 45°.
· Com a ferramenta de texto, clique em qualquer sítio e escreva uma nota. Enter termina e Shift+Enter muda de linha.

■ Linhas que acompanham a página
As linhas acompanham o texto quando desloca a página ou um painel dentro dela. Ctrl+Z anula e o botão do caixote do lixo apaga tudo.
(Em alguns sites, as linhas e as notas podem não acompanhar.)

■ Só o acesso necessário
Funciona apenas no separador em que clica (activeTab). Não pede acesso a todos os sites e não está presente em nenhuma página até o chamar.

■ Privacidade
Só a última ferramenta e a última cor são memorizadas, neste navegador. As suas linhas e o conteúdo das páginas nunca são guardados nem enviados.

Pode alterar o atalho em chrome://extensions/shortcuts.
```

**Polski (pl)**

```
Pióro lub zakreślacz na każdej stronie internetowej – wystarczy jeden skrót klawiszowy.

■ Zawsze pod ręką
· Naciśnij Ctrl+Shift+X lub kliknij ikonę na pasku narzędzi przeglądarki, aby wyświetlić na stronie pasek Inkline. Ponowne naciśnięcie go zamyka.
· 1 – pióro, 2 – zakreślacz, 3 – gumka, 4 – prostokąt, 5 – elipsa, 6 – strzałka, 7 – tekst. Klawisze Q, W, E i R zmieniają kolor.

■ Proste podkreślenia
· Przytrzymaj Shift lub rysuj prawym przyciskiem myszy, a nawet drżąca kreska stanie się prostą linią.
· Zakreślacz nigdy nie zasłania tekstu: słowa są widoczne zarówno na jasnych, jak i na ciemnych stronach.

■ Ramki, koła, strzałki i notatki
· Przeciągnij, aby narysować prostokąt, elipsę lub strzałkę. Przytrzymaj Shift lub prawy przycisk myszy, aby uzyskać kwadrat, koło lub kąty co 45°.
· Narzędziem tekstu kliknij w dowolnym miejscu i wpisz notatkę. Enter kończy, Shift+Enter dodaje nowy wiersz.

■ Linie, które zostają na stronie
Linie podążają za tekstem podczas przewijania – zarówno całej strony, jak i panelu wewnątrz niej. Ctrl+Z cofa, a przycisk kosza czyści wszystko.
(Na niektórych witrynach linie i notatki mogą nie podążać za tekstem.)

■ Tylko niezbędny dostęp
Rozszerzenie działa tylko na karcie, na której klikniesz jego ikonę (activeTab). Nie prosi o dostęp do wszystkich witryn i nie pojawia się na żadnej stronie, dopóki go nie wywołasz.

■ Prywatność
W tej przeglądarce zapamiętywane są tylko ostatnio używane narzędzie i kolor. Twoje linie i zawartość stron nigdy nie są zapisywane ani nigdzie wysyłane.

Skrót klawiszowy możesz zmienić na stronie chrome://extensions/shortcuts.
```

**Français (fr)**

```
Sortez un stylo ou un surligneur sur n'importe quelle page web d'un seul raccourci.

■ Prêt quand vous l'êtes
· Appuyez sur Ctrl+Maj+X ou cliquez sur l'icône de la barre d'outils pour afficher la barre sur la page. Appuyez de nouveau pour la fermer.
· 1 stylo, 2 surligneur, 3 gomme, 4 rectangle, 5 ellipse, 6 flèche, 7 texte. Q, W, E et R changent la couleur.

■ Des soulignements droits
· Maintenez Maj, ou dessinez avec le bouton droit de la souris : même un trait tremblant devient une ligne droite.
· Le surligneur ne cache jamais le texte : les mots restent lisibles sur les pages claires comme sombres.

■ Cadres, cercles, flèches et notes
· Faites glisser pour tracer un rectangle, une ellipse ou une flèche. Maintenez Maj ou le bouton droit pour un carré, un cercle ou des pas de 45°.
· Avec l'outil texte, cliquez n'importe où et tapez une note. Entrée termine, Maj+Entrée va à la ligne.

■ Des lignes qui suivent la page
Les lignes suivent le texte quand vous faites défiler la page ou un panneau à l'intérieur. Ctrl+Z annule, la corbeille efface tout.
(Sur certains sites, les lignes et les notes peuvent ne pas suivre.)

■ Seulement l'accès nécessaire
Il n'agit que sur l'onglet où vous cliquez (activeTab). Il ne demande pas l'accès à tous les sites et n'est présent sur aucune page tant que vous ne l'appelez pas.

■ Confidentialité
Seuls votre dernier outil et votre dernière couleur sont mémorisés, dans ce navigateur. Vos lignes et le contenu des pages ne sont jamais enregistrés ni envoyés.

Vous pouvez modifier le raccourci dans chrome://extensions/shortcuts.
```

**한국어 (ko)**

```
단축키 하나로 어느 웹 페이지에서나 펜·형광펜을 꺼내 밑줄을 긋습니다.

■ 바로 꺼내 쓰기
· Ctrl+Shift+X 또는 툴바 아이콘을 누르면 페이지 위에 도구 막대가 뜹니다. 한 번 더 누르면 닫힙니다.
· 1 펜, 2 형광펜, 3 지우개, 4 사각형, 5 원, 6 화살표, 7 텍스트. Q·W·E·R 로 색을 바꿉니다.

■ 반듯한 밑줄
· Shift 를 누른 채, 또는 마우스 오른쪽 버튼으로 그으면 손이 떨려도 반듯한 직선이 됩니다.
· 형광펜은 글자를 가리지 않습니다. 밝은 페이지와 어두운 페이지 모두에서 글자가 비쳐 보입니다.

■ 상자·원·화살표·메모
· 끌어서 사각형·원·화살표를 그립니다. Shift 나 오른쪽 버튼을 누른 채 끌면 정사각형·정원·45° 단위 화살표가 됩니다.
· 텍스트 도구로 아무 곳이나 누르고 메모를 씁니다. Enter 로 끝내고, Shift+Enter 로 줄을 바꿉니다.

■ 페이지와 함께 움직이는 선
그은 선은 페이지 전체든 페이지 안의 영역이든 스크롤하면 글자를 따라갑니다. Ctrl+Z 로 되돌리고, 휴지통 버튼으로 모두 지웁니다.
(일부 사이트에서는 선이나 메모가 따라가지 않을 수 있습니다.)

■ 필요한 권한만
누른 탭에만 들어갑니다(activeTab). 모든 사이트 접근 권한을 요구하지 않고, 평소에는 어떤 페이지에도 들어가 있지 않습니다.

■ 개인정보
마지막으로 고른 도구와 색만 이 브라우저 안에 기억합니다. 그은 선과 페이지 내용은 저장하거나 보내지 않습니다.

단축키는 chrome://extensions/shortcuts 에서 바꿀 수 있습니다.
```

### 개인정보 보호 탭

**단일 목적**

```
Lets the user draw pen and highlighter marks on the web page they are viewing.
```

**권한 사유**

| 권한 | 넣을 문장 |
|---|---|
| `activeTab` | Used so the drawing tools appear only on the tab where the user pressed the shortcut or clicked the toolbar icon. No other tabs are accessed. |
| `scripting` | Injects the drawing tools (content script) into that tab when the user asks. The extension is not present on any page otherwise. |
| `storage` | Remembers the last tool (pen, highlighter, eraser) and color the user chose, so they are ready next time. |

뜻 (한국어)
- `activeTab`: 사용자가 단축키·아이콘을 누른 탭에서만 그리기 도구를 띄운다. 다른 탭에는 접근하지 않는다
- `scripting`: 그 탭에 그리기 도구를 넣는다. 평소에는 어떤 페이지에도 들어가 있지 않다
- `storage`: 마지막으로 고른 도구와 색을 기억한다

**원격 코드**: "아니요"

**데이터 사용**: 수집하는 데이터 없음. 세 가지 확인란 모두 체크 (Dusk 와 같다)

**개인정보처리방침 URL** (한국어·영어가 한 문서에 있다)

```
https://github.com/joelweon/chrome-extension/blob/main/docs/privacy/inkline.md
```

---

## 배포 범위

대시보드의 "배포" 탭에서 **공개**를 고른다. 누구나 스토어에서 검색해 설치할 수 있다.

- 지역은 "모든 지역"으로 둔다
- 개발자 연락처 이메일은 등록 페이지에 보일 수 있다. 공개해도 되는 주소로 등록한다

## 심사

- 제출하면 보통 며칠 안에 끝난다. Dusk 는 `<all_urls>` 호스트 권한이 있어 Inkline 보다 오래 걸릴 수 있다
- 반려되면 메일로 사유가 온다. 권한 사유와 개인정보 탭 답이 실제 동작과 맞는지가 가장 흔한 반려 사유다
- 다음 버전은 `npm run release -- <폴더> <patch|minor|major>` 로 만든 zip 을 "패키지" 탭에 새로 올린다. 설치한 사용자에게는 자동으로 업데이트된다
  - 타입 검사·단위 테스트·빌드·E2E 가 모두 통과해야 `<폴더>/package.json`·`package-lock.json` 의 버전을 올리고 zip 을 만든다. 실패하면 아무것도 바뀌지 않는다
  - 미리 보기는 `--dry-run`, 버전을 그대로 두고 검사·zip 만 하려면 `current` (첫 출시)
  - 커밋·태그·push 는 하지 않는다. 끝나면 할 일을 보여 준다 (`git tag <폴더>-v<버전>`)
  - 권한을 늘리면 업데이트 뒤 Chrome 이 확장을 끄고 다시 허락을 받는다. 최소 Chrome 버전을 올리면 그보다 낮은 브라우저는 옛 버전에 머문다

## 사용량 보기

대시보드의 확장 항목 > "분석"에서 주간 사용자·설치·삭제 수를 본다. 지역·언어·OS 별로도 나뉜다.
