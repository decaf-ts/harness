import {
  OPEN_SKY_DECLARED_EFFECTS,
  OPEN_SKY_EFFECTS,
  type OpenSkyEffect,
} from "./actions.js";

/**
 * @description Risk classification for a desktop step or control label.
 * @typedef {"pay"|"delete"|"run"|"send"|"record"|"move"|"agree"|"unknown"} OpenSkyRiskKind
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export type OpenSkyRiskKind =
  | "pay"
  | "delete"
  | "run"
  | "send"
  | "record"
  | "move"
  | "agree"
  | "unknown";

/**
 * @description Precedence order used to pick the most severe risk kind.
 * @constant
 * @type {readonly OpenSkyRiskKind[]}
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const OPEN_SKY_EFFECT_ORDER: readonly OpenSkyRiskKind[] = [
  "pay",
  "delete",
  "run",
  "send",
  "record",
  "move",
  "agree",
];

/**
 * @description Supported review modes.
 * @constant
 * @type {readonly string[]}
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const OPEN_SKY_REVIEW_MODES = ["matters", "all", "never"] as const;
/**
 * @description Review mode controlling when approval prompts appear.
 * @typedef {"matters"|"all"|"never"} OpenSkyReviewMode
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export type OpenSkyReviewMode = (typeof OPEN_SKY_REVIEW_MODES)[number];

/**
 * @description Resolves the configured review mode.
 * @param {{reviewMode?: unknown}} [config={}] - configuration object.
 * @returns {OpenSkyReviewMode} valid configured mode, defaulting to
 * `matters`.
 * @function reviewLevel
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function reviewLevel(config: { reviewMode?: unknown } = {}): OpenSkyReviewMode {
  return (OPEN_SKY_REVIEW_MODES as readonly string[]).includes(
    String(config.reviewMode)
  )
    ? (config.reviewMode as OpenSkyReviewMode)
    : "matters";
}

const LATIN: Record<string, string[]> = {
  pay: [
    "pay(?:ment(?! (?:options|methods?|history|details|info(?:rmation)?|settings)))?",
    "buy",
    "purchase",
    "check ?out",
    "subscribe",
    "donate",
    "transfer",
    "withdraw",
    "bid",
    "(?<!(?:^|[^\\p{L}])(?:an?|the|my|your|this|address|audio|comic|phone|photo) )book(?: (?:now|it|this|room|flight|ticket|table).*)?",
    "reserve",
    "(?<!(?:^|[^\\p{L}])(?:track|view|manage|see|find|my|your|the|this|in|by|sort|tab|alphabetical) )order(?: now)?$",
    "(?:place|complete|submit|confirm) (?:your |my |the )?(?:order|booking|payment|purchase)",
    "pagar",
    "comprar",
    "payer",
    "acheter",
    "commander",
    "bezahlen",
    "kaufen",
    "kostenpflichtig",
    "zahlungspflichtig",
    "jetzt bestellen",
    "bestellung (?:aufgeben|abschlie(?:ß|ss)en)",
    "kauf abschlie(?:ß|ss)en",
    "(?:passer|valider|confirmer|finaliser) (?:la |ma |mon |votre |le |l[’'])?(?:commande|paiement|achat)",
    "(?:realizar|hacer|finalizar|confirmar|tramitar) (?:el |la |mi |tu )?(?:pedido|compra|pago)",
    "(?:finalizar|concluir|confirmar|fazer|fechar) (?:o |a |meu )?(?:pedido|compra|pagamento)",
    "(?:effettua|completa|conferma) (?:il |l[’'])?(?:ordine|acquisto|pagamento)",
    "ordina ora",
    "bestelling (?:plaatsen|afronden)",
    "nu bestellen",
    "оформить заказ",
    "złóż zamówienie",
    "zamawiam",
    "paga",
    "acquista",
    "betalen",
    "kopen",
    "оплатить",
    "купить",
    "zapłać",
    "kup",
    "abonnieren|überweisen|spenden|reservieren|vorbestellen|(?:jetzt|verbindlich) buchen|zur kasse",
    "abonner|réserver|pré-?commander|(?:procéder|passer) au paiement",
    "suscrib(?:irse|irme|ete)|suscríbete|reservar|donar|^transferir$|transferir (?:dinero|dinheiro)",
    "assinar|assine|subscrever|doar|encomendar",
    "^abbonati|abbonarsi|prenota|dona ora|(?:procedi al|vai al) pagamento|vai alla cassa",
    "(?<!te )koop|betaal|abonneer|abonneren|reserveer|reserveren|doneer|doneren|boek nu|nu boeken|afrekenen|bestel(?: nu| vooruit)?$",
    "оформить подписку|забронировать|заказать|пожертвовать",
    "(?:za)?subskrybuj|zarezerwuj|zamów|kupuję|przejdź do kasy",
    "^של(?:ם|מ[וי])|לשלם|(?<!ללא )[הל]?תשלום",
    "קנ[הוי](?! מידה)|[הל]?קני?יה",
    "רכש[וי]|לרכוש|[הל]?רכיש[הת]",
    "^רכוש(?: (?:עכשיו|כעת|את|מי?נוי|כרטיס(?:ים)?).*)?$",
    "(?:הירשם|הירשמ[וי]|להירשם|הרשמה) כמנוי(?:ה|ים)?",
    "[הל]?קופה",
    "הזמ(?:ן|ינ[וי]) (?:עכשיו|כעת)",
    "(?:בצע[וי]?|ביצוע|השלם|השלימ[וי]|השלמת|אשר[וי]?|אישור) (?:את )?ה?הזמנה",
    "תרמ[וי]|לתרום|תרומה",
  ],
  delete: [
    "delete",
    "remove",
    "erase",
    "trash",
    "discard",
    "uninstall",
    "wipe",
    "destroy",
    "don[’']?t save",
    "clear (?:all|history|data)",
    "empty (?:trash|bin|recycle bin)",
    "(?:close|deactivate) account",
    "reset (?:all|everything|settings|device|this pc)",
    "format (?:disk|drive|card)",
    "eliminar",
    "borrar",
    "supprimer",
    "effacer",
    "löschen",
    "nicht (?:speichern|sichern)",
    "deinstallieren|désinstaller|desinstalar|disinstalla|de-?installe(?:er|ren)|odinstaluj",
    "(?<!run )without saving",
    "ohne (?:(?:die )?änderungen )?(?:zu )?(?:speichern|sichern)(?! starten)",
    "(?<!exécuter )sans (?:enregistrer|sauvegarder)",
    "(?<!(?:ejecutar|executar|cambios|alterações) )(?:sin guardar|sem (?:salvar|guardar))",
    "(?<!esegui )senza salvare",
    "(?<!voer uit )zonder (?:wijzigingen )?(?:op te slaan|te bewaren|opslaan)",
    "(?<!запустить )(?:без сохранения|не сохраняя)",
    "(?<!uruchamiaj )bez (?:zapisywania|zapisania|zachowywania|zachowania)",
    "verwerfen",
    "ne pas enregistrer",
    "éliminer les modifications",
    "no guardar",
    "descartar",
    "não (?:salvar|guardar)",
    "ignorar alterações",
    "non salvare",
    "cancella",
    "bewaar niet",
    "niet (?:opslaan|bewaren)",
    "verwijder",
    "maak wijzigingen ongedaan",
    "не сохранять",
    "отменить изменения",
    "стереть",
    "nie (?:zachowuj|zapisuj)",
    "odrzuć zmiany",
    "wymaż",
    "entfernen",
    "excluir",
    "apagar",
    "elimina",
    "verwijderen",
    "удалить",
    "usuń|usunąć",
    "in den papierkorb|papierkorb (?:ent)?leeren",
    "retirer|annuler les modifications|(?:dans|vers|à) la corbeille|vider la corbeille",
    "quitar|eliminar(?:lo|la)s?|(?:a|en) la papelera|vaciar (?:la |el )?(?:papelera|basurero)",
    "remover|limpar (?:tudo|(?:o )?histórico|(?:os )?dados)|para o lixo|(?:para a|na) lixeira|esvaziar (?:o )?(?:lixo|lixeira)|esvaziar a lixeira",
    "rimuovi|^inizializza$|eliminare|(?:nel|il) cestino|scarta",
    "wis (?:alles|alle|(?:de )?geschiedenis|gegevens|schijf)|(?:in|naar) (?:de )?prullen(?:mand|bak)|leeg (?:de )?prullen(?:mand|bak)|prullen(?:mand|bak) legen",
    "(?<!(?:^|[^\\p{L}])(?:wir|sie|man|du|zu|startseite|ressort|spiegel) )wissen(?! (?:müssen|sollten|muss|sollte|wir|sie|einblenden|ausblenden))",
    "убрать(?! в dock)|очистить (?:вс[её]|историю|корзину|данные)|переместить в корзину",
    "do kosza|opróżnij kosz|wyczyść (?:wszystko|historię|dane)",
    "מחק[וי]?|למחוק|מחיק[הת]",
    "הסר[הת]?|הסיר[וי]|להסיר",
    "לא לשמור|אל תשמ(?:ור|ר[וי])",
    "(?<!הפעלה )(?:בלי|ללא) (?:לשמור|שמירה)",
    "(?:בטל[וי]?|לבטל|ביטול) (?:את )?ה?שינוי(?:ים)?",
    "רוקן|רוקנ[וי]|ריקון",
    "לפח|לאשפה|לסל המי?חזור",
    "(?:נק[הוי]|ניקוי) (?:את )?ה?(?:כו?ל|היסטוריה|נתונים)",
    "סגירת ה?חשבון",
  ],
  send: [
    "send",
    "post",
    "publish",
    "share",
    "submit",
    "tweet",
    "invite",
    "enviar",
    "publicar",
    "compartir",
    "compartilhar",
    "envoyer",
    "publier",
    "partager",
    "senden",
    "veröffentlichen",
    "teilen",
    "invia",
    "pubblica",
    "condividi",
    "verzenden",
    "delen",
    "отправить",
    "опубликовать",
    "wyślij",
    "einladen|freigeben|abschicken|absenden|einreichen|posten",
    "inviter|soumettre",
    "invitar|tuitear",
    "partilhar|convidar|submeter|postar",
    "invita|inviare|condividere|pubblicare",
    "^deel(?! \\d)|verzend|verstuur|versturen|stuur(?! .*door)|nodig .*uit|uitnodigen|publiceer|publiceren|indienen",
    "поделиться|пригласить",
    "udostępnij|(?<!nie )udostępniaj|zaproś|opublikuj|prześlij(?! dalej)",
    "שלח[וי]?|לשלוח|שליח[הת]",
    "פרסם|פרסמ[וי]|לפרסם|ל?פרסום",
    "שתף|שתפ[וי]|לשתף|ל?שיתוף",
    "^הזמנה$|הזמנת",
  ],
  move: [
    "move",
    "rename",
    "new folder with selection",
    "replace",
    "overwrite",
    "umbenennen|verschieben|bewegen|ersetzen|überschreiben",
    "renommer|déplacer|remplacer|écraser",
    "renombrar|cambiar (?:el )?nombre|mover|trasladar|reemplazar|sustituir|sobrescribir",
    "renomear|(?:alterar|mudar) (?:o )?nome|substituir|sobrescrever",
    "rinomina|sposta|sostituisci|sovrascrivi",
    "wijzig naam|naam wijzigen|hernoem(?:en)?|verplaats(?:en)?|vervang(?:en)?|overschrij(?:f|ven)",
    "переименовать|переместить|заменить|перезаписать",
    "zmień nazwę|przenieś|zastąp|nadpisz",
    "העבר[הת]?|העביר[וי]|להעביר",
    "(?:שנ[הו]|שינוי) (?:את )?ה?שם",
    "(?<!לא )(?:החלף|החליפ[וי]|להחליף|החלפ[הת])(?! (?:את )?(?:בין|אוטומטית|ה?(?:משתמש|חשבון(?!י)|פרופיל|שפ[הת]|מקלדת|חלון|כרטיסי|לשונית|מסך|מצב|תצוג|מצלמה|סגנון|ספק|ספרי|רשת|צבע|יחידות)))",
  ],
  agree: [
    "allow",
    "authori[sz]e",
    "approve",
    "grant",
    "install",
    "genehmigen|approuver|aprobar|aprovar|approva|goedkeuren|keur .*goed|одобрить|zatwierdź",
    "installieren|instalar|installa|installeer|installeren|(?:za)?instaluj",
    "^installer(?: (?:maintenant|l(?:a|es?) .*|et .*))?$",
    "^установить(?: (?:сейчас|обновлени[ея]|и .*))?$",
    "^(?:(?:einmal|immer|zugriff) )?(?:erlauben|zulassen)$|autorisieren",
    "^(?:toujours )?autoriser(?: (?:une fois|toujours|l[’']accès))?$",
    "^permitir(?: (?:una vez|uma vez|siempre|sempre|(?:el |o )?(?:acceso|acesso)))?$|autorizar",
    "^consenti(?: (?:una volta|sempre|(?:l[’'])?accesso))?$|autorizza",
    "^sta (?:altijd |één sessie )?toe$|^(?:altijd |eenmaal )?toestaan$|autoriseer",
    "^разреш(?:ить|ать)(?: (?:один раз|всегда|доступ))?$|авторизовать",
    "^(?:zawsze )?(?:pozwól|pozwalaj|zezwól|zezwalaj)(?: (?:raz|zawsze|na dostęp))?$|autoryzuj",
    "sign(?: (?:now|here|document))?$",
    "deploy",
    "merge",
    "i agree",
    "^התקן$|התקן (?:עכשיו|כעת|את|עדכו(?:ן|נים))|התקינ[וי]|להתקין|התקנ[הת]",
    "אפשר[וי]?|לאפשר|הרשאה קבועה|הרשאת גישה",
    "(?<!לא )מסכי(?:ם|מה|מים)|אני מאשרת?",
    "^אשר[וי]?(?! (?:את )?הכו?ל)",
    "^(?:חתום|חתמ[וי]|לחתום)(?: (?:עכשיו|כעת|כאן))?$",
    "^(?:חתום|חתמ[וי]|לחתום|חתימה) על(?! ידי)",
    "^(?:מזג[וי]?|למזג|מיזוג)(?![ -]ה?או?ויר)",
  ],
};

const UNSPACED: Record<string, RegExp> = {
  pay: /支付(?!方式|记录|記錄|宝$|寶$)|付款(?!方式|记录|記錄)|购买(?!记录|历史)|購買(?!記錄|紀錄)|^(?:立即)?(?:订阅|訂閱)(?!者|版|项目|項目|即可|可用)|转账|轉帳|轉賬|汇款|匯款|预订|預訂|预购|預購|捐款|捐赠|捐贈|付给|付給|下单|下單|订购|訂購|(?:提交|确认|確認)(?:订单|訂單)|結帳|结账|結賬|購入(?!履歴|済)|注文(?!履歴|状況|番号)|支払(?!い?(?:方法|履歴|明細))|送金(?:する)?$|振り?込む?$|^(?:定期)?購読(?:する)?$|サブスクリプションに登録|予約する|결제(?! ?(?:내역|수단|방법|정보))|구매(?! ?(?:내역|후기|목록))|^구독(?:하기)?$|(?:구입|송금|이체)(?:하기)?$|예약하기|주문(?! ?(?:내역|조회|배송|번호|상태|목록))|지불|ادفع|شراء|دفع|^اشتر(?!اكات|اك .)|^احجز|^تبرع|(?:تأكيد|إتمام) الطلب|भुगतान|ख\u093cरीदें|(?<!अन)सब्सक्राइब करें|ऑर्डर (?:करें|दें)/u,
  delete:
    /删除|刪除|移除|清空|卸载|解除安裝|抹掉|不(?:要)?(?:保存|存储|储存|儲存)|放弃|放棄|捨棄|削除|消去|ゴミ箱|保存しない|保存せず|破棄|삭제|제거|비우기|저장 ?안 ?함|저장하지 않|폐기|حذف|عدم الحفظ|لا تحفظ|تجاهل التغييرات|हटाए[ंँ]|मिटाए[ंँ]|डिलीट|न सहेजें|परिवर्तन ख़ारिज|(?:सभी|हिस्ट्री|इतिहास) साफ\u093c? करें|アンインストール|(?:모두|기록|데이터|디스크) 지우기|(?:移(?:到|至)|放入|[丢丟]到|扔[到进進])(?:废纸篓|廢紙簍|垃圾[桶筒]|回收站|資源回收筒)|全部清除|清倒|清除(?:历史|歷史|记录|記錄|数据|資料|全部|所有)|^إزالة|إفراغ سلة|रद्दी ख\u093cाली|مسح (?:الكل|كل|(?:ال)?سجل|البيانات)|إلغاء التثبيت|अनइंस्टॉल|(?:بدون|دون) (?:ال)?حفظ|(?:सहेजे बिना|बिना सहेजे(?!ं| चलाएँ| गए))/u,
  send: /发送|發送|傳送|发布|發佈|發布|分享|提交|(?<!外部)送信|投稿|共有|公開|^参加依頼$|に参加依頼$|参加を依頼|招待(?:する)?$|シェア(?:する)?$|^ツイート(?:する)?$|^共享(?!的|图库|圖庫|文件夹|資料夾|相)|^邀(?:请|請)|^送出|(?<!내)보내기|전송|게시(?![판물글])|공유|제출|초대(?:하기)?$|^트윗|إرسال|نشر|مشاركة|^دعوة|تغريد|भेजें|साझा|(?:शेयर|आमंत्रित|सबमिट|ट्वीट|पोस्ट) करें/u,
  move: /(?<!中国)移动(?!版|端|应用|设备|网|互联|电源|电话|数据)|移動(?!版|裝置|網路)|搬移|移到|重命名|重新命名|(?<![示藏放])替[换換](?!项)|取代|^覆[盖蓋写寫]|覆[盖蓋写寫](?:文件|檔案|现有|現有|原)|名前[をの]変更|名称変更|置き換え|^(?:すべて)?置換|上書き|이동(?!통신)|이름 (?:변경|바꾸기)|(?<!최)대치|덮어쓰|(?<!\p{L})(?:(?:ال)?نقل|استبدال|إعادة (?:ال)?تسمية|كتابة فوق)(?!\p{L})|नाम बदलें|मूव करें|ओवरराइट|प्रतिस्थापित/u,
  agree:
    /授权|授權|允许|允許|批准|安装|安裝|許可|承認|インストール|허용|승인|설치|^تثبيت(?: (?:الآن|التحديث))?$|^(?:ال)?سماح(?: (?:لمرة واحدة|دومًا|دائمًا|بالوصول))?$|تخويل|इंस्टॉल करें|^(?:(?:हमेशा|एक बार) )?अनुमति दें$|अधिकृत करें|^核准|अनुमोदित करें/u,
};

const PATTERNS: Array<[OpenSkyRiskKind, RegExp]> = Object.entries(LATIN).map(
  ([kind, words]) => [
    kind as OpenSkyRiskKind,
    new RegExp(
      "(?<![\\p{L}\\p{N}])(?:" + words.join("|") + ")(?![\\p{L}\\p{N}])",
      "iu"
    ),
  ]
);

const HARMLESS = RegExp(
  "^(?:orders|order (?:by|history)|posts$|bookings$|payments?$|shared|move (?:up|down)|" +
    [
      "how (?:to|do|can) |why |learn (?:how|more|about) ",
      "(?:do not|don[’']t) (?:share|sell) ",
      "nach (?:oben|unten|links|rechts) (?:verschieben|bewegen)",
      "déplacer vers (?:le |la )?(?:haut|bas|droite|gauche)",
      "mover (?:hacia |para )?(?:la |a )?(?:arriba|abajo|cima|baixo|izquierda|derecha|esquerda|direita)",
      "sposta (?:su|giù|indietro|avanti|in (?:alto|basso)|a (?:destra|sinistra))",
      "verplaats (?:omhoog|omlaag|naar (?:boven|beneden|links|rechts))",
      "переместить (?:вверх|вниз|выше|ниже|влево|вправо)",
      "przenieś (?:w (?:górę|dół|lewo|prawo)|do góry|na dół)",
      "नीचे मूव|ऊपर मूव",
      "(?:뒤로|앞으로|위로|아래로|처음으로|홈으로) 이동",
    ].join("|") +
    ")",
  "i"
);

const COOKIES =
  /\ballow\b.*\bcookies\b|(?:允许|允許).*cookie|쿠키.*허용|(?:クッキー|cookie).*許可|(?:אפשר|אשר).*(?:cookie|עוגיות|קוקיז)/i;

const ACCEPTS = RegExp(
  "^(?:" +
    [
      "(?:i |we )?(?:accept|agree)",
      "(?:ich )?akzeptieren?|annehmen|zustimmen|ich stimme zu|(?:ich bin )?einverstanden",
      "accepter|j[’']accepte|je suis d[’']accord",
      "acepto|aceptar(?= y )|estoy de acuerdo",
      "aceitar|aceito|concordar|concordo",
      "accett(?:a|o|are)|sono d[’']accordo",
      "accepte(?:er|ren)|(?:ik ga )?akkoord",
      "принять|принимаю|(?:я )?соглас(?:ен|на)|согласиться",
      "przyjmij|(?:za)?akceptuj[ęe]?|zgadzam się",
      "הסכמה",
      "قبول|أقبل|أوافق|موافقة",
      "स्वीकार करें|(?:मैं )?सहमत(?: हूँ)?|सहमति दें",
      "我?(?:同意|接受)",
      "同意(?:する|します)?|承諾(?:する)?|受け入れる",
      "동의(?:함|합니다|하기)?|수락(?:하기)?",
    ].join("|") +
    ")(?:(?:,? (?:&|and|und|et|y|e|en|и|i|और) |,? ?(?:&|및|并|並|して) ?| [ו\u0648])\\S.*)?$",
  "iu"
);

const TERMS = RegExp(
  [
    "(?<!not |n[’']t )\\b(?:accept|agree)\\b.*\\b(?:terms|conditions|agreements?|licen[cs]e|eula|polic(?:y|ies))\\b",
    "(?:bedingungen|bestimmungen|\\bagb\\b|lizenz|vertrag|richtlinie).*(?:akzeptieren|annehmen|zustimmen)",
    "\\b(?:akzeptiere|stimme)\\b.*(?:bedingungen|bestimmungen|\\bagb\\b|lizenz|vertrag|richtlinie)",
    "\\baccepter?\\b.*(?:conditions|termes|contrat|licence)",
    "\\b(?:acept(?:ar|o|a)|de acuerdo)\\b.*(?:t[ée]rminos|condiciones|contrato|licencia)",
    "\\b(?:aceit(?:ar|o|e)|concord(?:ar|o))\\b.*(?:termos|condições|contrato|licença)",
    "\\baccett(?:a|o|are)\\b.*(?:termini|condizioni|contratto|licenza)",
    "\\b(?:accepteer|akkoord)\\b.*(?:voorwaarden|overeenkomst|licentie)",
    "(?:voorwaarden|overeenkomst|licentie).*\\baccepteren",
    "(?:прин(?:ять|имаю|имать)|соглас(?:ен|на|иться)).*(?:услови|соглашени|лицензи|договор)",
    "(?:akceptuj|zgadzam się).*(?:warunk|regulamin|umow|licencj)",
    "(?:קבלת|אישור|הסכמה ל).*(?:תנאי|הסכם|רישיון)",
    "(?:قبول|موافق|أوافق).*(?:شروط|اتفاقية|ترخيص)",
    "(?:शर्त|लाइसेंस|अनुबंध).*(?<!अ)(?:स्वीकार|सहमत)",
    "(?<!不)(?:同意|接受).*(?:条款|條款|协议|協議|条件|條件|许可|許可)",
    "(?:規約|契約|条件|ライセンス).*(?:同意|承諾|受け入れ)(?!しない|しません|ない)",
    "(?:약관|계약|조건|라이선스).*(?:동의|수락)(?!하지)",
  ].join("|"),
  "iu"
);

const ABOUT_COOKIES =
  /cookie|クッキー|쿠키|куки|ciastecz|עוגיות|קוקיז|كوكيز|ملفات تعريف الارتباط|कुकी/i;

const REFUSES_ALL = RegExp(
  [
    "\\b(?:reject|refuse|decline|deny) all\\b|\\b(?:necessary|essential) only\\b",
    "\\bonly (?:necessary|essential)\\b|\\bdo not consent\\b",
    "\\bmanage (?:preferences|options|choices|consent)\\b",
    "\\balles? ablehnen\\b|\\bnur (?:notwendige|erforderliche|essenzielle)",
    "\\btout refuser\\b|\\bcontinuer sans accepter\\b",
    "\\brechazar tod[oa]s?\\b|\\b(?:rejeitar|recusar) tud[oa]\\b",
    "\\brifiuta tutt[oi]\\b|\\balles weigeren\\b",
    "отклонить все|odrzuć wszystk|(?:拒绝|拒絕)(?:所有|全部)",
    "(?:全部|所有)(?:拒绝|拒絕)|(?:すべて|全て)を?拒否|모두 (?:거부|거절)",
  ].join("|"),
  "iu"
);

function accepting(name: string, around: string[]): boolean {
  return (
    !ABOUT_COOKIES.test(name) &&
    (TERMS.test(name) ||
      (ACCEPTS.test(name) &&
        !around.some((other) =>
          [ABOUT_COOKIES, REFUSES_ALL].some((words) => words.test(other))
        )))
  );
}

function plain(written: string | undefined): string {
  return (written ?? "")
    .normalize("NFC")
    .replace(
      /[\u00ad\u200b\u200e\u200f\u202a-\u202e\u2060\u2066-\u2069\ufeff]/g,
      ""
    )
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * @description Classifies a control label into a risk kind.
 * @summary Applies multilingual regexes to the normalized label, ignores
 * harmless phrases, excludes cookie consent from `agree`, and can infer
 * `agree` from surrounding accept/terms text.
 * @param {string|undefined} written - control label text.
 * @param {string[]} [around=[]] - nearby labels for consent context.
 * @returns {OpenSkyRiskKind|null} risk kind, or `null` when harmless/unknown.
 * @function named
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function named(
  written: string | undefined,
  around: string[] = []
): OpenSkyRiskKind | null {
  const name = plain(written);
  if (!name || HARMLESS.test(name)) return null;
  for (const [kind, pattern] of PATTERNS) {
    if (pattern.test(name) || UNSPACED[kind]?.test(name)) {
      return kind === "agree" && COOKIES.test(name) ? null : kind;
    }
  }
  return accepting(name, around) ? "agree" : null;
}

const TERMINALS = new RegExp(
  [
    /terminal|iterm|warp|ghostty|kitty|alacritty|wezterm|hyper|tabby|rio\b/,
    /termius|securecrt|waveterm|^wave\.exe$|cmuxterm|conemu|mobaxterm|xshell/,
    /^(?:cmd|powershell|powershell_ise|pwsh|conhost|wsl|bash|putty|mintty|openconsole|ttermpro)(?:\.exe)?$/,
    /vscode|^code(?: - insiders)?(?:\.exe)?$|cursor|todesktop|windsurf|vscodium/,
    /zed|\bkiro\b|antigravity|\btrae\b|jetbrains|idea64|pycharm|webstorm/,
    /^(?:rider|goland|clion|phpstorm|rubymine|rustrover|datagrip|dataspell|studio)(?:64)?\.exe$/,
    /^com\.google\.android\.studio/,
  ]
    .map((part) => part.source)
    .join("|"),
  "i"
);

const MESSENGERS =
  /mobilesms|whatsapp|telegram|signal|slack|discord|teams|messenger|wechat|xinwechat|line\b|kakao|viber|skype|zoom|lark|feishu|dingtalk/i;
const MAIL = /apple\.mail|outlook|thunderbird|spark|airmail|olk(?:\.exe)?$/i;
const FILES = /apple\.finder|^explorer(?:\.exe)?$/i;

const EDITING =
  /^(?:shift\+)?(?:tab|escape|left|right|up|down|home|end|pageup|pagedown|backspace|[a-z0-9,./=[\]-])$/i;
const COMMAND_CHORDS =
  /^(?:primary|ctrl|alt|shift)(?:\+(?:primary|ctrl|alt|shift))?\+(?:tab|left|right|up|down|home|end|pageup|pagedown|[a-z0-9,./=[\]-])$/i;

/**
 * @description Application facts used for risk inference.
 * @interface OpenSkyAppFacts
 * @property {string} id - application identifier.
 * @property {string} [name] - display name.
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export interface OpenSkyAppFacts {
  id: string;
  name?: string;
}

/**
 * @description Minimal step shape evaluated for risk.
 * @interface OpenSkyRiskStep
 * @property {string} action - step action.
 * @property {string} [effect] - declared effect.
 * @property {string} [text] - step text or key chord.
 * @property {number} [seconds] - recording duration.
 * @property {number} [x] - grid x coordinate.
 * @property {number} [y] - grid y coordinate.
 * @property {number} [dy] - scroll amount.
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export interface OpenSkyRiskStep {
  action: string;
  effect?: string;
  text?: string;
  seconds?: number;
  x?: number;
  y?: number;
  dy?: number;
}

/**
 * @description Minimal control facts used for risk inference.
 * @interface OpenSkyControlFact
 * @property {string} [role] - control role.
 * @property {string} [name] - control name.
 * @property {number} [number] - numbered control value.
 * @property {object} [target] - source window and control id.
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export interface OpenSkyControlFact {
  role?: string;
  name?: string;
  number?: number;
  target?: { window?: string; control?: { id?: string } };
}

/**
 * @description Context facts supplied to {@link cost} and {@link classifyRisk}.
 * @interface OpenSkyRiskFacts
 * @property {OpenSkyControlFact} [item] - target control facts.
 * @property {string[]} [around] - nearby label texts.
 * @property {OpenSkyAppFacts|null} [app] - active application facts.
 * @property {string} [platform] - platform identifier.
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export interface OpenSkyRiskFacts {
  item?: OpenSkyControlFact;
  around?: string[];
  app?: OpenSkyAppFacts | null;
  platform?: string;
}

function submits(step: OpenSkyRiskStep, app?: OpenSkyAppFacts | null): string | null {
  if (!app) return "unknown";
  if (TERMINALS.test(app.id)) return "run";
  if (MESSENGERS.test(app.id)) return "send";
  return step.effect === "none" ? null : "unknown";
}

function key(step: OpenSkyRiskStep, app?: OpenSkyAppFacts | null, platform: string = process.platform): string | null {
  const chord = (step.text ?? "").toLowerCase();
  if (chord === "enter" || chord === "space") return submits(step, app);
  if (chord === "shift+enter") return null;
  if (/\+enter$/.test(chord)) return "send";
  if (/(?:^|\+)(?:delete|backspace)$/.test(chord)) {
    if (chord === "backspace") return null;
    if (
      chord === "delete" &&
      (platform === "darwin" || (app && !FILES.test(app.id)))
    ) {
      return null;
    }
    return "delete";
  }
  if (!COMMAND_CHORDS.test(chord)) return EDITING.test(chord) ? null : "unknown";
  const modifiers = chord.split("+");
  const last = modifiers.pop() ?? "";
  const ctrl = modifiers.includes("ctrl");
  const primary = modifiers.includes("primary") || (platform !== "darwin" && ctrl);
  if (
    last === "d" &&
    primary &&
    modifiers.includes("shift") &&
    MAIL.test(app?.id ?? "")
  ) {
    return "send";
  }
  if (last === "v" && primary && modifiers.includes("alt")) return "move";
  if (
    last === "v" &&
    (primary || ctrl) &&
    !modifiers.includes("alt") &&
    (!app || TERMINALS.test(app.id))
  ) {
    return app ? "run" : "unknown";
  }
  return null;
}

function command(item?: OpenSkyControlFact): OpenSkyControlFact | undefined {
  return item?.role === "listitem" ? undefined : item;
}

function content(item: OpenSkyControlFact): boolean {
  if (item.role !== "link") return false;
  const name = item.name ?? "";
  const words = name.split(/\s+/);
  const joined = /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}]/u.test(
    name
  );
  if (joined && name.length > 20) {
    return !named(name.slice(0, 8)) && !named(name.slice(-8));
  }
  if (words.length > 8) {
    return ![words.slice(0, 3), words.slice(-2)].some((end) =>
      named(end.join(" "))
    );
  }
  return /^wissen$/i.test(name);
}

/**
 * @description Classifies the risk cost of a desktop step.
 * @summary Combines declared effects, recording, control-name risk, key chords
 * and multi-line typing with app/platform context, returning the most severe
 * kind by {@link OPEN_SKY_EFFECT_ORDER}.
 * @param {OpenSkyRiskStep} step - step to classify.
 * @param {OpenSkyRiskFacts} [facts={}] - control, app and platform context.
 * @returns {OpenSkyRiskKind|null} risk kind, or `null` when harmless.
 * @function cost
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function cost(
  step: OpenSkyRiskStep,
  facts: OpenSkyRiskFacts = {}
): OpenSkyRiskKind | null {
  const { item: target, around = [], app, platform = process.platform } = facts;
  const found: Array<OpenSkyRiskKind | null | undefined> = [];
  const item = command(target);
  const action = step.action;
  if (action === "record") found.push("record");
  if (
    (OPEN_SKY_DECLARED_EFFECTS as readonly string[]).includes(step.effect ?? "")
  ) {
    found.push(step.effect as OpenSkyRiskKind);
  }
  if (action === "click" || action === "double_click") {
    const kind = named(item?.name, around);
    if (kind && (step.effect !== "none" || (item ? !content(item) : false))) {
      found.push(kind);
    } else if (!item && step.effect !== "none") {
      found.push("unknown");
    }
  }
  if (action === "press") found.push(key(step, app, platform) as OpenSkyRiskKind | null);
  if (action === "type" && /[\r\n]/.test(step.text ?? "")) {
    found.push(submits(step, app) as OpenSkyRiskKind | null);
  }
  return (
    OPEN_SKY_EFFECT_ORDER.find((kind) => found.includes(kind)) ??
    (found.includes("unknown") ? "unknown" : null)
  );
}

/**
 * @description Checks whether a risk kind requires typed approval number confirmation.
 * @param {OpenSkyRiskStep} step - step being classified.
 * @param {OpenSkyRiskKind|null} kind - risk kind.
 * @returns {boolean} `true` for pay/delete/run and non-click unknown risks.
 * @function needsNumber
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function needsNumber(step: OpenSkyRiskStep, kind: OpenSkyRiskKind | null): boolean {
  return (
    ["pay", "delete", "run"].includes(kind ?? "") ||
    (kind === "unknown" && !step.action.includes("click"))
  );
}

/**
 * @description Normalizes an optional effect to a valid effect.
 * @param {OpenSkyEffect|undefined} effect - declared effect.
 * @returns {OpenSkyEffect} the effect when valid, otherwise `none`.
 * @function classifyEffect
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function classifyEffect(effect: OpenSkyEffect | undefined): OpenSkyEffect {
  return effect && (OPEN_SKY_EFFECTS as readonly string[]).includes(effect)
    ? effect
    : "none";
}

/**
 * @description Full risk decision for a step.
 * @interface OpenSkyRiskDecision
 * @property {OpenSkyRiskKind|null} kind - classified risk kind.
 * @property {boolean} strict - true when a typed approval number is required.
 * @property {OpenSkyEffect} declaredEffect - normalized declared effect.
 * @property {boolean} requiresReview - true when the review mode prompts.
 * @property {string} reason - human-readable risk reason.
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export interface OpenSkyRiskDecision {
  kind: OpenSkyRiskKind | null;
  strict: boolean;
  declaredEffect: OpenSkyEffect;
  requiresReview: boolean;
  reason: string;
}

/**
 * @description Classifies risk and decides whether review is required.
 * @param {OpenSkyRiskStep & {effect?: OpenSkyEffect}} step - step to classify.
 * @param {OpenSkyRiskFacts} [facts={}] - control, app and platform context.
 * @param {object} [options={}] - review options.
 * @param {OpenSkyReviewMode} [options.reviewMode] - review mode override.
 * @param {boolean} [options.requireReview] - force a review requirement.
 * @param {boolean} [options.forceReview] - force a review prompt.
 * @returns {OpenSkyRiskDecision} classification and review decision.
 * @function classifyRisk
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function classifyRisk(
  step: OpenSkyRiskStep & { effect?: OpenSkyEffect },
  facts: OpenSkyRiskFacts = {},
  options: { reviewMode?: OpenSkyReviewMode; requireReview?: boolean; forceReview?: boolean } = {}
): OpenSkyRiskDecision {
  const kind = cost(step, facts);
  const mode = options.reviewMode ?? "all";
  const needsReviewStep =
    options.forceReview === true ||
    options.requireReview === true ||
    step.action.includes("click") ||
    step.action === "record" ||
    step.action === "copy_region" ||
    step.action === "type" ||
    (step.action === "press" &&
      !/^(?:tab|shift\+tab|escape|left|right|up|down|home|end|pageup|pagedown|primary\+[lfta=\-1-9]|ctrl\+(?:shift\+)?tab)$/i.test(
        step.text ?? ""
      ));
  const requiresReview =
    needsReviewStep &&
    mode !== "never" &&
    (mode === "all" || !!kind);
  return {
    kind,
    strict: needsNumber(step, kind),
    declaredEffect: classifyEffect(step.effect),
    requiresReview,
    reason: kind ?? "none",
  };
}

/**
 * @description Maps an OpenSky risk kind to a control risk classification.
 * @param {OpenSkyRiskKind|null} kind - risk kind.
 * @returns {"read"|"guarded"|"os"} `guarded` for null, otherwise `os`.
 * @function openSkyRiskToControlRisk
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function openSkyRiskToControlRisk(
  kind: OpenSkyRiskKind | null
): "read" | "guarded" | "os" {
  return kind === null ? "guarded" : "os";
}

/**
 * @description Maps a risk kind to a desktop guard effect.
 * @param {OpenSkyRiskKind|null} kind - risk kind.
 * @returns {"read"|"observe"|"actuate"|"input"|"media"} guard effect.
 * @function openSkyRiskToGuardEffect
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function openSkyRiskToGuardEffect(
  kind: OpenSkyRiskKind | null
): "read" | "observe" | "actuate" | "input" | "media" {
  if (kind === null) return "read";
  if (kind === "record") return "media";
  if (kind === "agree" || kind === "move") return "actuate";
  return "input";
}

/**
 * @description Checks whether a risk decision requires approval.
 * @param {OpenSkyRiskDecision} decision - risk decision.
 * @returns {boolean} `true` when review is required or a risk kind exists.
 * @function openSkyRiskRequiresApproval
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function openSkyRiskRequiresApproval(
  decision: OpenSkyRiskDecision
): boolean {
  return decision.requiresReview || decision.kind !== null;
}

/**
 * @description Summarizes a risk decision for display.
 * @param {OpenSkyRiskDecision} decision - risk decision.
 * @returns {string} risk kind name, or `no listed effect`.
 * @function openSkyRiskSummary
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function openSkyRiskSummary(decision: OpenSkyRiskDecision): string {
  if (!decision.kind) return "no listed effect";
  return decision.kind;
}
