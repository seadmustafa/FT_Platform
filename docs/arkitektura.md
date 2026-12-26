# Vendimet e arkitekturës

**Një server, jo mikroshërbime.** Shtatë filiale dhe disa qindra porosi në ditë i mban lehtë një Spring Boot me një PostgreSQL. Modulet (`order`, `catalog`, `staff`…) janë paketa të ndara, që të mund të nxirren më vonë nëse duhet.

**SQL i drejtpërdrejtë, pa ORM.** Rregullat më të rëndësishme (historiku, çmimet me datë) jetojnë në bazë. `JdbcClient` i mban pyetjet të dukshme dhe raportet të thjeshta.

**Historiku mbrohet nga baza, jo nga butonat.** Triggerat e PostgreSQL ndalojnë `UPDATE`, `DELETE` dhe `TRUNCATE` te porositë, rreshtat e tyre, anulimet, çmimet dhe `audit_log`. Anulimi shton një dokument korrigjues; porosia mbetet. Kufiri i kësaj mbrojtjeje: kush zotëron vetë bazën (superuser) mund t'i heqë triggerat, prandaj fjalëkalimi i bazës i takon vetëm atij që mban serverin, dhe kopjet rezervë ruhen veçmas.

**Çmimi del vetëm nga serveri.** Aplikacionet dërgojnë produktin dhe zgjedhjet. Shuma që tregojnë është paraprake.

**Porosia ka ID nga pajisja.** Dërgimi i dytë i së njëjtës porosi kthen të parën. Kjo e bën të sigurt punën me internet të dobët dhe punën offline.

**Numrat 1–59 për arkën, 60–99 për porositë nga larg.** Arka mund të japë numra pa internet pa u përplasur me aplikacionin ose WhatsApp-in.

**Sesione në bazë, jo JWT.** Kur dikush largohet nga puna, hyrja i mbyllet në çast. Tokenët ruhen vetëm si hash.

**Dita e punës fillon në 05:00.** Rr. Mine Peza mbyllet në 02:00; ajo shitje i përket ditës së mëparshme.

**NIPT-i.** Çdo filial lidhet me një subjekt. Një subjekt për të gjithë, ose një për çdo pronar: sistemi i mban të dyja pa ndryshuar kodin.

**Serveri flet me kode, jo me fjali.** Gabimi vjen si `second_person_required` dhe përkthehet në aplikacion.

**Klienti hyn vetëm me telefon.** Kodi vlen 10 minuta, një herë, me pesë prova; numri dhe adresa IP kanë kufi kërkesash. Tokeni i klientit dhe ai i stafit hapin dyer të ndara.

**Pikët janë libër llogarie.** Çdo fitim, kthim dhe këmbim është një rresht që nuk ndryshohet, dhe balanca është shuma e tyre. Pikët jepen kur porosia mbyllet, jo kur bëhet, dhe kthehen kur anulohet.

**Një ofertë në javë.** Kufirin e zbaton serveri për çdo klient, jo personi që e dërgon.

**Njoftimet shkruhen bashkë me ndryshimin.** Rreshti hyn në të njëjtin transaksion me porosinë dhe dërgohet pastaj, ndaj një push i dështuar nuk e prish porosinë.

**Fshirja e llogarisë.** Hiqen emri, numri, adresat dhe komentet. Porositë dhe shumat mbeten pa person.

**AI kupton, serveri vendos.** Claude kthen vetëm kodet e produkteve dhe qëllimin e klientit, sipas një skeme. Serveri kontrollon menunë, llogarit shumën dhe shkruan përmbledhjen. Asnjë porosi nuk krijohet pa konfirmimin e klientit dhe asnjë nuk gatuhet pa pranimin e stafit.

**Një person merr çdo rast të ndjeshëm.** Alergjitë, ankesat, rimbursimet, zëri, fotot dhe çdo gabim i AI-së i kalojnë stafit. Kur shkruan stafi, asistenti hesht derisa t'i kthehet biseda.

**Çfarë i dërgohet Claude.** Menuja, emri i klientit dhe mesazhet e bisedës; numri i telefonit jo, përveç kur klienti e shkruan vetë. Modeli fillestar është Claude Haiku 5.5, më i liri; `AI_MODEL` e ndryshon pa prekur kodin. Nëse filtri i sigurisë refuzon një mesazh, bisedën e merr stafi (me Sonnet provohet më parë një model tjetër). Bisedat te ne fshihen 90 ditë pas mesazhit të fundit.

**Dritarja 24-orëshe.** WhatsApp lejon tekst të lirë vetëm deri në 24 orë pas mesazhit të fundit të klientit. Për më vonë duhen mesazhe model të miratuara nga Meta, që ende nuk janë ndërtuar.

**Arka shkruan te vetja, pastaj dërgon.** Çdo shitje ruhet në disk bashkë me numrin e kuponit dhe hyn në një radhë. Rruga është e njëjta me internet dhe pa të, ndaj nuk ka një mënyrë "offline" që provohet vetëm ditën kur bie rrjeti. Serveri i njeh përsëritjet nga ID-ja.

**IndexedDB, jo SQLite.** Plani thoshte SQLite. IndexedDB jep të njëjtat transaksione dhe punon njësoj në shfletues dhe në Windows, me një kod të vetëm. Kufizimi: të dhënat që presin janë vetëm në atë pajisje derisa të dërgohen.

**Çdo arkë ka serinë dhe numrat e vet.** Deri në dy arka për filial: 1–29 dhe 30–59. Asnjë numër nuk përplaset pa internet. Një arkë e zëvendësuar merr seri të re.

**Çfarë nuk punon pa internet.** Ekrani i kuzhinës në një kompjuter tjetër nuk merr porosi të reja; arka i printon bonën me letër. Porositë me telefon, pagesa e porosive që s'kanë ardhur ende, anulimi dhe mbyllja e turnit presin internetin. PIN-in pa internet e përdor vetëm kush ka hyrë më parë në atë arkë.

**Turni.** Arkëtari numëron pa e ditur sa pritet. Diferenca mbi 100 L kërkon shpjegim. Kur arka prishet, përgjegjësi e mbyll turnin nga paneli.

**Fiskalizimi në provë.** Arka lëshon kuponin dhe NSLF-në, serveri e regjistron brenda 48 orëve dhe merr NIVF-në. Sot e bën vetëm `TestFiscalProvider`, me kode që nisin me "TEST-". Kodet, seritë dhe forma e kuponit duhen përshtatur me kërkesat e ofruesit të certifikuar. Serveri nuk ndizet me një `FISCAL_MODE` tjetër.

**Anulimi i një porosie të paguar.** Lekët dalin nga turni i hapur dhe lëshohet një dokument korrigjues në serinë `<filiali>-K`. Kuponi i parë nuk preket.

**Thirrja me zë.** Regjistrimet 1–99 janë në pajisje për shqip, anglisht, italisht, turqisht, greqisht dhe arabisht. Ekrani i sallës kërkon një prekje kur niset, sepse shfletuesi nuk lejon zë pa të.

**Kosto standarde.** Çdo përbërës ka një kosto pa TVSH që e vendos qendra. Çmimi i furnitorit ruhet veçmas dhe njofton kur kalon koston, por nuk e ndryshon vetë: marzhi nuk lëviz pas shpine. Kostoja e një shitjeje mbahet siç ishte atë ditë.

**Receta me versione.** Një menu përmban produkte të tjera, vetëm një nivel poshtë. Mishi dhe salca vijnë nga zgjedhja e klientit, të shumëzuara me porcionin e madhësisë.

**Stoku është libër lëvizjesh.** Shitja, hyrja, humbja, transferimi dhe numërimi janë rreshta që nuk ndryshohen. Gjendja mund të bjerë nën zero: kjo tregon një hyrje të pashënuar dhe nuk e ndalon shitjen.

**Sa mbetet.** Xhiroja pa TVSH minus përbërësit e shitur, humbjet, mungesat, shpenzimet dhe komisionin e Wolt. Pagesa e mallit (kategoria Mall) nuk zbritet, përndryshe malli do të numërohej dy herë. Paga dhe qiraja ndahen në ditët që mbulojnë. Shifra është para tatimeve dhe nuk zëvendëson kontabilistin.

**Komenti i javës.** Claude shkruan disa fjali mbi shifrat e raportit. Serveri krahason çdo numër në tekst me tabelën dhe e hedh poshtë tekstin kur një numër nuk gjendet aty. Pa çelës, paneli shfaq vërejtje me rregulla.

**Menaxheri në telefon është paneli.** I njëjti kod, i instalueshëm te ekrani bazë, me njoftime Web Push të koduara. Kështu telefoni ka gjithçka që ka kompjuteri dhe nuk pret miratim nga dyqanet. Çelësat krijohen vetë në nisjen e parë dhe ruhen në bazë.

**Fatura e biznesit.** Blerësi ruhet kur përdoret herën e parë; regjistri i tatimeve nuk është i lidhur. Pas lëshimit ka vetëm korrigjim për të gjithë shumën.

**Motoristët janë të të gjitha filialeve.** Motoristi nuk i përket një filiali. Kur filiali pranon porosinë, kuzhina e sheh dhe në të njëjtën kohë oferta i shkon një motoristi, atij që arrin më shpejt. Ka 30 sekonda për t'u përgjigjur, pastaj oferta kalon te tjetri. Një motorist me porosi nga i njëjti filial mund të marrë edhe të tjera, deri në tre. Përgjegjësi mund ta caktojë vetë në çdo çast.

**Radha e kyçjeve.** Caktimi kyç gjithmonë porosinë e parë dhe pastaj radhën e dërgesave, që dy motoristë të mos marrin të njëjtën porosi.

**Motoristi pa sinjal.** Çdo hap ka numrin e vet unik dhe orën kur ndodhi. Ruhet në telefon dhe dërgohet me radhë; i njëjti hap i dërguar dy herë numërohet një herë. Pranimi i një oferte kërkon internet, sepse dikush tjetër mund ta ketë marrë.

**Kuponi lëshohet në dorëzim.** Paraja merret te dera, ndaj kuponi i dërgesës lëshohet në atë çast, me seri të veçantë për çdo filial. Porosia e kthyer nuk ka kupon.

**Një zarf për filial.** Paratë e klientëve i përkasin filialit që gatoi, jo motoristit dhe as filialit tjetër. Motoristi e dorëzon shumën, dikush në filial e numëron dhe e pranon; vetëm atëherë hyn në sirtar. Çfarë mungon mbetet borxh i motoristit dhe turni nuk mbyllet pa e sqaruar.

**Klienti që nuk hap derën.** Mesazhi shkon vetë me WhatsApp, me aplikacion ose me SMS. Motoristi pret 5 minuta para se ta kthejë porosinë; filiali vendos nëse e dërgon përsëri apo e anulon.

**Vendndodhja.** Lexohet vetëm gjatë turnit dhe me aplikacionin hapur. Ruhet vetëm vendi i fundit, jo rruga e bërë.

## Çfarë duhet konfirmuar nga klienti

- Kuponi i dërgesës: në dorëzim, si tani, apo në nisje nga filiali. Duhet pyetur kontabilisti.
- Kufijtë e dërgesave: 20.000 L me vete, 30 sekonda për përgjigje, 5 minuta pritje te dera, tre porosi njëherësh.
- Marrëdhënia e punës me motoristët dhe kush përgjigjet kur mungojnë paratë.
- Si paguhen motoristët: paga ose shpërblimi për dërgesë nuk llogaritet nga sistemi.

- Recetat, porcionet dhe kostot e vërteta të përbërësve.
- Komisioni i Wolt: është 0 derisa të konfirmohet, ndaj fitimi del më i lartë. Vendoset te Filialet.
- Kufijtë: marzhi 55%, diferenca e inventarit 3%, porosi malli për 3 ditë, arka pa lidhje 30 minuta.
- Mishrat, salcat dhe sa mishra lejon çdo madhësi. Emrat dhe çmimet vijnë nga faqja publike në Wolt (Komuna e Parisit, dhjetor 2026).
- Orari i saktë i çdo filiali, sidomos i premteve dhe fundjavave.
- Emri dhe adresa e filialit të shtatë.
- Kufiri 1.000 L për anulimin me dy persona dhe tarifa 200 L e dërgesës.
- 1 pikë për çdo 10 L, shpërblimet me pikë dhe rrezja 4 km e dërgesës.
- Kush i mbulon zbritjet e ofertave kur pronarët janë të ndryshëm: filiali ku përdoret kuponi, apo qendra.
- Teksti që u tregon klientëve në WhatsApp se përgjigjet një asistent dhe se si ruhen bisedat.
- Ofruesi i certifikuar i fiskalizimit dhe NIPT-i i çdo filiali.
- Kufiri 100 L për diferencën e sirtarit dhe a mjaftojnë dy arka për filial.
- Modeli i printerëve dhe a kanë filialet terminal banke.
- Zërat: sintetikët e tanishëm apo regjistrim me zë njeriu.
