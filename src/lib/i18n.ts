import type { CoreActivityState, SupportedLanguage, WorkspaceSection } from '../types/omnix';

export interface LanguageStrings {
  dir: 'ltr' | 'rtl';
  label: string;
  systemTitle: string;
  newConversation: string;
  commandPlaceholder: string;
  send: string;
  listening: string;
  uploadFiles: string;
  nav: Record<WorkspaceSection, string>;
  coreStates: Record<CoreActivityState, string>;
  rightPanel: {
    title: string;
    activeAgents: string;
    currentTask: string;
    progress: string;
    connectedTools: string;
    currentModel: string;
    recentActivity: string;
    idleTask: string;
  };
  quickCommands: Array<{ label: string; prompt: string; mode: 'god' | 'research' | 'developer' | 'creative' | 'autonomous' }>;
  auth: {
    signIn: string;
    signOut: string;
    localSessionNotice: string;
  };
}

export const TRANSLATIONS: Record<SupportedLanguage, LanguageStrings> = {
  en: {
    dir: 'ltr',
    label: 'English',
    systemTitle: 'OMNIX',
    newConversation: 'New Conversation',
    commandPlaceholder: 'Issue a directive, upload files, or ask OMNIX to reason, research, or build...',
    send: 'Execute',
    listening: 'Listening...',
    uploadFiles: 'Attach Files',
    nav: {
      command: 'Command Center',
      agents: 'AI Agents',
      swarm: 'Agent Swarm',
      autonomous: 'Autonomous Worker',
      research: 'Research Lab',
      creative: 'Creative Studio',
      developer: 'Development Lab',
      projects: 'Projects',
      memory: 'Memory',
      files: 'Files',
      settings: 'Settings',
    },
    coreStates: {
      IDLE: 'Idle · Ready',
      LISTENING: 'Listening to Voice',
      THINKING: 'Deep Reasoning',
      RESEARCHING: 'Verifying Sources',
      EXECUTING: 'Executing Workflow',
      RESPONDING: 'Synthesizing Output',
    },
    rightPanel: {
      title: 'Intelligence Telemetry',
      activeAgents: 'Active Agents',
      currentTask: 'Current Task',
      progress: 'Execution Progress',
      connectedTools: 'Connected Tools',
      currentModel: 'Active Model',
      recentActivity: 'Recent Activity',
      idleTask: 'Awaiting directive',
    },
    quickCommands: [
      {
        label: 'Architect Full-Stack System',
        prompt: 'Design a resilient, scalable architecture for a real-time collaborative analytics platform, including database schema, API contracts, and security boundaries.',
        mode: 'developer',
      },
      {
        label: 'Deep Verified Research',
        prompt: 'Research the latest verified breakthroughs in solid-state battery energy density and compare competing approaches with citations and uncertainty notes.',
        mode: 'research',
      },
      {
        label: 'Launch Autonomous Plan',
        prompt: 'Plan and draft a complete product launch kit: positioning memo, technical landing copy, and risk checklist.',
        mode: 'autonomous',
      },
      {
        label: 'Creative Concept Forge',
        prompt: 'Create a distinctive brand identity, naming architecture, and visual direction for a next-generation spatial computing studio.',
        mode: 'creative',
      },
    ],
    auth: {
      signIn: 'Sign in with Google',
      signOut: 'Sign Out',
      localSessionNotice: 'Sign in with Google to sync projects, conversations, and memory across devices.',
    },
  },
  fr: {
    dir: 'ltr',
    label: 'Français',
    systemTitle: 'OMNIX',
    newConversation: 'Nouvelle Conversation',
    commandPlaceholder: 'Donnez une directive, importez des fichiers ou demandez à OMNIX de raisonner, chercher ou construire...',
    send: 'Exécuter',
    listening: 'Écoute...',
    uploadFiles: 'Joindre Fichiers',
    nav: {
      command: 'Centre de Commande',
      agents: 'Agents IA',
      swarm: 'Essaim d’Agents',
      autonomous: 'Travailleur Autonome',
      research: 'Labo Recherche',
      creative: 'Studio Créatif',
      developer: 'Labo Développement',
      projects: 'Projets',
      memory: 'Mémoire',
      files: 'Fichiers',
      settings: 'Paramètres',
    },
    coreStates: {
      IDLE: 'Veille · Prêt',
      LISTENING: 'Écoute Vocale',
      THINKING: 'Raisonnement Profond',
      RESEARCHING: 'Vérification Sources',
      EXECUTING: 'Exécution en Cours',
      RESPONDING: 'Synthèse en Cours',
    },
    rightPanel: {
      title: 'Panneau d’Intelligence',
      activeAgents: 'Agents Actifs',
      currentTask: 'Tâche Actuelle',
      progress: 'Progression',
      connectedTools: 'Outils Connectés',
      currentModel: 'Modèle Actif',
      recentActivity: 'Activité Récente',
      idleTask: 'En attente de directive',
    },
    quickCommands: [
      {
        label: 'Architecture Système',
        prompt: 'Concevez une architecture résiliente pour une plateforme analytique temps réel avec schéma, API et sécurité.',
        mode: 'developer',
      },
      {
        label: 'Recherche Vérifiée',
        prompt: 'Analysez les dernières avancées vérifiées sur les batteries à l’état solide avec citations et limites.',
        mode: 'research',
      },
      {
        label: 'Plan Autonome',
        prompt: 'Planifiez un kit complet de lancement produit avec mémo stratégique et liste de contrôle.',
        mode: 'autonomous',
      },
      {
        label: 'Concept Créatif',
        prompt: 'Créez une identité de marque distinctive et une direction visuelle pour un studio spatial.',
        mode: 'creative',
      },
    ],
    auth: {
      signIn: 'Connexion Google',
      signOut: 'Déconnexion',
      localSessionNotice: 'Connectez-vous avec Google pour synchroniser vos projets et votre mémoire.',
    },
  },
  ar: {
    dir: 'rtl',
    label: 'العربية',
    systemTitle: 'OMNIX',
    newConversation: 'محادثة جديدة',
    commandPlaceholder: 'أدخل أمراً ذكياً، أرفق ملفات، أو اطلب من OMNIX التفكير والبحث والبناء...',
    send: 'تنفيذ',
    listening: 'جارٍ الاستماع...',
    uploadFiles: 'إرفاق ملفات',
    nav: {
      command: 'مركز القيادة',
      agents: 'الوكلاء الأذكياء',
      swarm: 'سرب الوكلاء',
      autonomous: 'العامل المستقل',
      research: 'مختبر البحث',
      creative: 'الاستوديو الإبداعي',
      developer: 'مختبر التطوير',
      projects: 'المشاريع',
      memory: 'الذاكرة',
      files: 'الملفات',
      settings: 'الإعدادات',
    },
    coreStates: {
      IDLE: 'جاهز للعمل',
      LISTENING: 'استماع صوتي نشط',
      THINKING: 'تفكير منطقي عميق',
      RESEARCHING: 'تحقق من المصادر',
      EXECUTING: 'تنفيذ المهام',
      RESPONDING: 'صياغة النتيجة',
    },
    rightPanel: {
      title: 'لوحة الذكاء الحية',
      activeAgents: 'الوكلاء النشطون',
      currentTask: 'المهمة الحالية',
      progress: 'تقدم التنفيذ',
      connectedTools: 'الأدوات المتصلة',
      currentModel: 'النموذج النشط',
      recentActivity: 'النشاط الأخير',
      idleTask: 'بانتظار تعليماتك',
    },
    quickCommands: [
      {
        label: 'تصميم نظام برمجي متكامل',
        prompt: 'صمم بنية برمجية متكاملة وقابلة للتوسع لمنصة تحليلات فورية مع قاعدة البيانات والواجهات البرمجية والأمان.',
        mode: 'developer',
      },
      {
        label: 'بحث علمي موثق',
        prompt: 'ابحث في أحدث التطورات الموثقة في بطاريات الحالة الصلبة وقارن بينها مع المصادر ومستوى اليقين.',
        mode: 'research',
      },
      {
        label: 'إطلاق خطة مستقلة',
        prompt: 'خطط لمشروع إطلاق منتج رقمي متكامل مع مذكرة استراتيجية وخطة تنفيذ.',
        mode: 'autonomous',
      },
      {
        label: 'توليد هوية إبداعية',
        prompt: 'ابتكر هوية بصرية وتسمية وتوجهاً فنياً لاستوديو تقنيات الحوسبة المكانية.',
        mode: 'creative',
      },
    ],
    auth: {
      signIn: 'تسجيل الدخول عبر Google',
      signOut: 'تسجيل الخروج',
      localSessionNotice: 'سجل الدخول عبر Google لمزامنة مشاريعك ومحادثاتك وذاكرة OMNIX.',
    },
  },
  darija: {
    dir: 'rtl',
    label: 'الدارجة المغربية',
    systemTitle: 'OMNIX',
    newConversation: 'محادثة جديدة',
    commandPlaceholder: 'عطي لـ OMNIX شي مهمة، طلع الملفات، ولا سولو يبحث ويصاوب ليك أي مشروع...',
    send: 'خدم',
    listening: 'كنسمع ليك...',
    uploadFiles: 'زيد ملفات',
    nav: {
      command: 'مركز القيادة',
      agents: 'الوكلاء الأذكياء',
      swarm: 'جماعة الوكلاء',
      autonomous: 'الخدمة الأوتوماتيكية',
      research: 'مختبر البحث',
      creative: 'ستوديو الإبداع',
      developer: 'مختبر البرمجة',
      projects: 'المشاريع',
      memory: 'الذاكرة',
      files: 'الملفات',
      settings: 'الإعدادات',
    },
    coreStates: {
      IDLE: 'واجد للخدمة',
      LISTENING: 'كنسمع الصوت',
      THINKING: 'كيفكر بعمق',
      RESEARCHING: 'كيقلب فالمصادر',
      EXECUTING: 'خدام على المهمة',
      RESPONDING: 'كيجمع النتيجة',
    },
    rightPanel: {
      title: 'لوحة الذكاء',
      activeAgents: 'الوكلاء اللي خدامين',
      currentTask: 'المهمة الحالية',
      progress: 'فين وصلات الخدمة',
      connectedTools: 'الأدوات المربوطة',
      currentModel: 'الموديل الخدام',
      recentActivity: 'آخر التحركات',
      idleTask: 'كيتسنا الأمر ديالك',
    },
    quickCommands: [
      {
        label: 'صاوب بنية ديال تطبيق كامل',
        prompt: 'صاوب ليا هندسة كاملة ديال منصة ويب سريعة وآمنة مع قاعدة البيانات والـ API، وشرحها بوضوح.',
        mode: 'developer',
      },
      {
        label: 'بحث مدقق بالمصادر',
        prompt: 'دير ليا بحث موثق على أحدث التطورات فبطاريات الحالة الصلبة مع المصادر الموثوقة.',
        mode: 'research',
      },
      {
        label: 'خطة مشروع أوتوماتيكية',
        prompt: 'قسم ليا خطة إطلاق مشروع رقمي من البداية حتى النهاية مع الخطوات المهمة والمخاطر.',
        mode: 'autonomous',
      },
      {
        label: 'أفكار وهوية إبداعية',
        prompt: 'قترح عليا فكرة وهوية بصرية عصرية لمشروع تقني جديد بالدارجة والعربية.',
        mode: 'creative',
      },
    ],
    auth: {
      signIn: 'دخل بحساب Google',
      signOut: 'خرج',
      localSessionNotice: 'دخل بحساب Google باش تحفظ المشاريع والذاكرة ديالك فأي جهاز.',
    },
  },
};
