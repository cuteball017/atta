// All user-facing copy lives here (Japanese / ja-JP).
//
// Keep every label, button, placeholder, helper text and error message in this
// single dictionary so the UI can be translated or reworded in one place.

export const ja = {
  app: {
    name: "ATTA 落とし物登録",
    tagline: "拾得物を登録・管理しましょう",
  },

  nav: {
    register: "登録",
    settings: "設定",
  },

  common: {
    back: "戻る",
    next: "次へ",
    cancel: "キャンセル",
    retry: "やり直す",
    loading: "読み込み中…",
    submitting: "送信中…",
    required: "必須",
    optional: "任意",
    copy: "コピー",
    copied: "コピーしました",
  },

  login: {
    title: "ログイン",
    subtitle: "スタッフアカウントでサインインしてください",
    emailLabel: "スタッフメール",
    emailPlaceholder: "example@email.com",
    passwordLabel: "パスワード",
    passwordPlaceholder: "••••••••",
    rememberDevice: "この端末を14日間記憶する",
    submit: "ログイン",
    forgotPassword: "パスワードをお忘れですか",
    issuedByAdmin: "アカウントは施設管理者が発行します",
    mfaRequiredNote: "ログイン後に2段階認証が必要です",
    contactAdmin: "アカウントについて問い合わせる →",
    errorInvalid: "メールアドレスまたはパスワードが正しくありません。",
    errorGeneric: "ログイン処理でエラーが発生しました。",
  },

  mfa: {
    verifyTitle: "2段階認証",
    verifySubtitle: "認証アプリに表示された6桁のコードを入力してください",
    codeRenews: (sec: string) => `${sec} 後にコードが更新されます`,
    verify: "認証する",
    verifying: "認証中…",
    rememberDevice: "この端末を14日間記憶する",
    firstTimeTitle: "認証アプリは初めてですか？",
    firstTimeBody:
      "Microsoft / Google Authenticator などの認証アプリをインストールし、QRをスキャンすると6桁のコードが自動で生成されます。",
    setupLink: "認証アプリを設定する →",
    verifyHelpTitle: "コードが確認できないときは",
    verifyHelpBody:
      "登録済みの認証アプリ（Microsoft / Google Authenticator など）に表示される最新の6桁を入力してください。コードは30秒ごとに更新されます。",
    errorInvalidCode: "コードが正しくありません。もう一度お試しください。",
    errorGeneric: "認証に失敗しました。時間をおいて再度お試しください。",

    enrollTitle: "認証アプリの設定",
    enrollSubtitle:
      "認証アプリでQRコードをスキャンするか、シークレットキーを登録してください",
    enrollOpenApp: "認証アプリで開く",
    enrollSecretLabel: "シークレットキー",
    enrollScanHint: "QRをスキャンできない場合は、上のキーを手入力してください。",
    enrollConfirmLabel: "アプリに表示された6桁を入力して有効化",
    enrollActivate: "有効化する",
    enrollGenerating: "QRコードを生成しています…",
    enrollError: "認証アプリの登録に失敗しました。再読み込みしてください。",
  },

  home: {
    greeting: (name: string) => `こんにちは、${name}さん`,
    heading: "落とし物を登録しましょう",
    photoCardTitle: "写真で落とし物を登録",
    photoCardBody: "AIが自動で分析・入力",
    manualCardTitle: "手入力で登録",
    manualCardBody: "写真なしで情報のみ入力",
    howtoTitle: "登録はこのように進みます",
    step1Title: "撮影",
    step1Body: "落とし物を写真で撮るだけ",
    step2Title: "AI分析",
    step2Body: "品目・色・特徴を自動入力",
    step3Title: "確認・登録",
    step3Body: "発見場所を入力して完了",
    noticeTitle: "見つけたらすぐに登録",
    noticeBody: "保管・返却は管理室が担当します",
  },

  camera: {
    title: "落とし物を撮影",
    capture: "撮影",
    retake: "撮り直す",
    analyze: "AIで分析",
    preparing: "準備中…",
    permissionError: "カメラを起動できませんでした。権限を確認してください。",
    chooseFromLibrary: "ライブラリから選ぶ",
    portraitOnly: "縦向きにしてご利用ください",
  },

  analysis: {
    title: "AI分析結果",
    analyzedBadge: "AIが分析しました",
    analyzing: "AIが画像を分析しています…",
    summaryTitle: "特徴の分析",
    reanalyze: "再分析",
    continue: "登録を続ける",
    failed: "画像を分析できませんでした。手入力で続けられます。",
  },

  // Registration form fields.
  register: {
    title: "落とし物登録",
    autoFilledBadge: "AI分析で自動入力されました",
    nameLabel: "名称",
    namePlaceholder: "例）ワイヤレスイヤホン",
    brandLabel: "ブランド名",
    brandPlaceholder: "例）Sony",
    colorLabel: "色",
    colorPlaceholder: "例）ブラック",
    featureLabel: "特徴",
    featurePlaceholder: "例）ノイズキャンセリング、ケース付属 など",
    placeLabel: "場所",
    placePlaceholder: "例）H棟1F エントランス",
    categoryLabel: "カテゴリー",
    categoryPlaceholder: "カテゴリーを選択",
    categoryOptions: [
      "モバイル機器",
      "周辺機器",
      "時計",
      "文具",
      "書籍・書類",
      "衣類・靴下",
      "イヤホン",
      "日用品・雑貨",
      "飲食物",
      "貴重品",
    ],
    remarksLabel: "備考",
    remarksPlaceholder: "例）傷あり、バッテリー残量70% など",
    rightsLabel: "拾得者の権利",
    addImageLabel: "画像の追加",
    addImageAria: "写真を追加",
    removeImageAria: "写真を削除",
    addImageConfirm: "この写真を追加",
    registrantLabel: "登録スタッフ",
    statusAutoNote: "「保管中」として自動記録されます",
    statusStored: "保管中",
    submit: "登録する",
    submitting: "登録中…",
    errorRequiredCategory: "カテゴリーを入力してください。",
    errorRequiredName: "名称を入力してください。",
    errorGeneric: "登録に失敗しました。もう一度お試しください。",
    requiredModalTitle: "未入力の必須項目があります",
    requiredModalBody: "次の項目を入力してから登録してください。",
    requiredModalOk: "入力する",
  },

  done: {
    title: "登録が完了しました",
    body: "落とし物を保管中として記録しました。",
    registerMore: "続けて登録する",
    backHome: "ホームへ戻る",
  },

  settings: {
    title: "設定",
    accountSection: "アカウント",
    signedInAs: (email: string) => `${email} でログイン中`,
    mfaAdminNote:
      "2段階認証のリセットは管理者が行います。認証アプリを変更・紛失した場合は管理者にお問い合わせください。",
    logout: "ログアウト",
    loggingOut: "ログアウト中…",
    logoutError: "ログアウトに失敗しました。",
  },

  errors: {
    network: "通信エラーが発生しました。接続を確認してください。",
    unexpected: "予期しないエラーが発生しました。",
  },
};

// Structural shape shared by every language dictionary (ko / en / zh implement
// this exact shape). Not `as const` so string literals widen to `string`.
export type Messages = typeof ja;
