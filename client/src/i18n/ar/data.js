/* Enum labels, report columns and server messages. */
export default {
  // Campaign types
  'Social Media': 'وسائل التواصل الاجتماعي', 'Paid Advertising': 'إعلانات مدفوعة', Seo: 'تحسين محركات البحث', SEO: 'تحسين محركات البحث',
  Email: 'البريد الإلكتروني', Content: 'المحتوى', Influencer: 'المؤثرون', Branding: 'الهوية التجارية', Events: 'الفعاليات',
  'Product Launch': 'إطلاق منتج', Other: 'أخرى',
  // Campaign statuses
  Draft: 'مسودة', Planned: 'مخطط لها', Active: 'نشطة', Paused: 'متوقفة مؤقتًا', Completed: 'مكتملة', Cancelled: 'ملغاة',
  // Platforms
  Facebook: 'فيسبوك', Instagram: 'إنستغرام', Google: 'جوجل', Youtube: 'يوتيوب', YouTube: 'يوتيوب', Tiktok: 'تيك توك', TikTok: 'تيك توك',
  Linkedin: 'لينكدإن', LinkedIn: 'لينكدإن', X: 'إكس', Snapchat: 'سناب شات', Website: 'الموقع الإلكتروني', Whatsapp: 'واتساب', WhatsApp: 'واتساب',
  Multi: 'متعدد المنصات', Offline: 'خارج الإنترنت', Unspecified: 'غير محدد',
  // Audience segments
  'Potential customers': 'عملاء محتملون', 'Existing customers': 'عملاء حاليون', 'Returning customers': 'عملاء عائدون',
  'High-value customers': 'عملاء ذوو قيمة عالية', 'Website visitors': 'زوار الموقع', 'Social followers': 'متابعو التواصل الاجتماعي',
  'Custom segment': 'شريحة مخصصة', Potential: 'محتملون', Existing: 'حاليون', Returning: 'عائدون', 'High Value': 'قيمة عالية',
  'Website Visitors': 'زوار الموقع', 'Social Followers': 'متابعو التواصل', Custom: 'مخصص',
  // Client statuses
  Prospect: 'محتمل', Inactive: 'غير نشط',
  // Tasks
  'To Do': 'قيد الانتظار', Todo: 'قيد الانتظار', 'In Progress': 'قيد التنفيذ', 'In Review': 'قيد المراجعة',
  Low: 'منخفضة', Medium: 'متوسطة', High: 'عالية', Urgent: 'عاجلة',
  // Expense categories
  Advertising: 'إعلانات', 'Content Production': 'إنتاج المحتوى', Software: 'برمجيات', Printing: 'طباعة', 'Agency Fees': 'أتعاب الوكالة', Travel: 'سفر',
  // Content
  Post: 'منشور', Video: 'فيديو', Story: 'ستوري', Reel: 'ريل', Ad: 'إعلان', Article: 'مقال', Creative: 'تصميم إبداعي',
  Idea: 'فكرة', Approved: 'معتمد', Published: 'منشور', Ideas: 'أفكار', Drafts: 'مسودات',
  // Events
  Event: 'فعالية', Deadline: 'موعد نهائي', Meeting: 'اجتماع', Launch: 'إطلاق',
  // Roles
  Administrator: 'مسؤول النظام', Admin: 'مسؤول', Manager: 'مدير', Employee: 'موظف', Client: 'عميل', 'Client (portal)': 'عميل (البوابة)',
  // Budget states
  Ok: 'سليم', OK: 'سليم', Warning: 'تحذير', Over: 'تجاوز', 'Over budget': 'تجاوز الميزانية', 'Budget warning': 'تحذير الميزانية', Healthy: 'سليمة', 'Near the limit': 'قريبة من الحد',
  // Integration states
  'Connected · verified': 'متصل · تم التحقق', 'Not connected': 'غير متصل', 'Setup required': 'يتطلب الإعداد', 'Connection error': 'خطأ في الاتصال',
  Not_configured: 'غير مُعد', 'Not Configured': 'غير مُعد', Error: 'خطأ', Running: 'قيد التشغيل', Success: 'نجح', success: 'نجح', failed: 'فشل', running: 'قيد التشغيل',
  // Data sources
  'Manual entry': 'إدخال يدوي', 'Imported file': 'ملف مستورد', 'Google Ads (verified)': 'Google Ads (موثّق)', 'Meta Ads (verified)': 'Meta Ads (موثّق)',
  'Meta organic (verified)': 'Meta العضوي (موثّق)', 'Manual / imported': 'يدوي / مستورد', 'Verified (API)': 'موثّق (API)',
  'Mixed (verified + manual)': 'مختلط (موثّق + يدوي)', 'No data': 'لا توجد بيانات', 'Mixed: verified + manual data': 'مختلط: بيانات موثّقة ويدوية',
  'Verified platform data': 'بيانات منصات موثّقة', 'Manual / imported data (unverified)': 'بيانات يدوية / مستوردة (غير موثّقة)',
  Manual: 'يدوي', Imported: 'مستورد', 'Google Ads': 'Google Ads', 'Meta Ads': 'Meta Ads', 'Meta Organic': 'Meta العضوي',
  // Report types & titles
  'Campaign performance': 'أداء الحملات', Budget: 'الميزانية', Spending: 'الإنفاق', 'Campaign comparison': 'مقارنة الحملات',
  'Campaign progress': 'تقدم الحملات', 'Employee workload': 'عبء عمل الموظفين', 'Client campaigns': 'حملات العملاء', Audiences: 'الجماهير',
  'Platform performance': 'أداء المنصات', 'Campaign status': 'حالة الحملات',
  'Campaign Performance Report': 'تقرير أداء الحملات', 'Budget Report': 'تقرير الميزانية', 'Spending Report': 'تقرير الإنفاق',
  'Campaign Comparison': 'مقارنة الحملات', 'Campaign Progress Report': 'تقرير تقدم الحملات', 'Employee Workload Report': 'تقرير عبء عمل الموظفين',
  'Client Campaign Report': 'تقرير حملات العملاء', 'Audience Report': 'تقرير الجماهير', 'Platform Performance Report': 'تقرير أداء المنصات',
  'Campaign Status Report': 'تقرير حالة الحملات',
  // Report columns / summary labels
  Campaign: 'الحملة', Campaigns: 'الحملات', Impressions: 'مرات الظهور', Reach: 'الوصول', Clicks: 'النقرات', Conversions: 'التحويلات',
  'Avg. CTR': 'متوسط نسبة النقر', 'Conv. rate': 'معدل التحويل', 'Ad spend (metrics)': 'الإنفاق الإعلاني (المقاييس)', 'Data source': 'مصدر البيانات',
  'Total budget': 'إجمالي الميزانية', 'Total spent': 'إجمالي المنفق', Remaining: 'المتبقي', Utilization: 'نسبة الاستخدام', 'Budget state': 'حالة الميزانية',
  Spent: 'المنفق', Expenses: 'المصروفات', 'Largest category': 'أكبر فئة', 'Average expense': 'متوسط المصروف', Vendor: 'المورّد',
  'Campaigns compared': 'الحملات المقارنة', 'Cost / conversion': 'التكلفة لكل تحويل', 'Average progress': 'متوسط التقدم',
  'Behind schedule': 'متأخرة عن الجدول', 'Time elapsed': 'الوقت المنقضي', 'Tasks done': 'المهام المنجزة', 'On track': 'على المسار',
  Yes: 'نعم', No: 'لا', Behind: 'متأخرة', 'Active employees': 'الموظفون النشطون', 'Open tasks': 'المهام المفتوحة', 'Overdue tasks': 'المهام المتأخرة',
  'Job title': 'المسمى الوظيفي', 'Completed (30d)': 'مكتملة (30 يومًا)', 'Est. size': 'الحجم التقديري', 'Total estimated size': 'إجمالي الحجم التقديري',
  Platforms: 'المنصات', 'Spent (expenses)': 'المنفق (المصروفات)', Start: 'البداية', End: 'النهاية', Industry: 'القطاع', 'Progress %': 'نسبة التقدم %',
  'Time elapsed %': 'الوقت المنقضي %', Open: 'فتح', Overdue: 'متأخرة', 'Estimated size': 'الحجم التقديري', Breakdown: 'التفصيل',
  DRAFT: 'مسودة', PLANNED: 'مخطط لها', ACTIVE: 'نشطة', PAUSED: 'متوقفة', COMPLETED: 'مكتملة', CANCELLED: 'ملغاة',
  'Performance metrics labelled "Manual / imported" were entered by your team and are not verified by an ad platform. Only "Verified (API)" values were synced from a connected integration.':
    'المقاييس الموسومة بـ «يدوي / مستورد» أدخلها فريقك ولم تتحقق منها أي منصة إعلانية. فقط القيم «موثّق (API)» تمت مزامنتها من تكامل متصل.',
  '"Behind" means progress trails the elapsed share of the timeline by more than 15 points.': '«متأخرة» تعني أن التقدم يقل عن نسبة الوقت المنقضي بأكثر من 15 نقطة.',
  'Audience performance aggregates metrics of all campaigns linked to the audience.': 'أداء الجمهور يجمع مقاييس كل الحملات المرتبطة به.',
  // Integrations (server catalogue)
  'Facebook & Meta Ads': 'فيسبوك وإعلانات Meta', 'WhatsApp Business': 'واتساب للأعمال',
  'Import campaigns and sync spend, impressions, clicks, conversions, CTR and CPC from Google Ads.': 'استيراد الحملات ومزامنة الإنفاق ومرات الظهور والنقرات والتحويلات ونسبة النقر وتكلفة النقرة من Google Ads.',
  'Connect Facebook Pages and Meta ad accounts to sync paid campaign insights and page audience size.': 'اربط صفحات فيسبوك وحسابات إعلانات Meta لمزامنة إحصاءات الحملات المدفوعة وحجم جمهور الصفحات.',
  'Instagram Business accounts linked to your Facebook Pages (via Meta login): followers and media counts.': 'حسابات إنستغرام للأعمال المرتبطة بصفحاتك على فيسبوك (عبر تسجيل دخول Meta): المتابعون وعدد المنشورات.',
  'WhatsApp Cloud API: verify your business number, list approved templates, send confirmed template messages and receive webhooks.': 'واجهة WhatsApp Cloud API: تحقق من رقم نشاطك، واعرض القوالب المعتمدة، وأرسل رسائل قوالب بعد التأكيد، واستقبل الإشعارات.',
  // Server / network messages
  'Something went wrong': 'حدث خطأ ما', 'Cannot reach the server': 'تعذر الاتصال بالخادم', 'Internal server error': 'خطأ داخلي في الخادم',
  'Invalid credentials': 'بيانات الدخول غير صحيحة', 'Authentication required': 'يجب تسجيل الدخول', 'Validation failed': 'البيانات المدخلة غير صالحة',
  'You do not have permission to perform this action': 'ليست لديك صلاحية لتنفيذ هذا الإجراء', 'Sign-in failed': 'فشل تسجيل الدخول',
  'Too many login attempts. Try again in 15 minutes.': 'محاولات دخول كثيرة. حاول مرة أخرى بعد 15 دقيقة.',
  'Too many requests, please slow down.': 'طلبات كثيرة جدًا، يرجى التمهل.',
  'This account has been deactivated. Contact your administrator.': 'تم إيقاف هذا الحساب. تواصل مع مسؤول النظام.',
  'Your account is waiting for administrator approval. You will be able to sign in once it is approved.': 'حسابك بانتظار موافقة مسؤول النظام. ستتمكن من تسجيل الدخول بعد الموافقة عليه.',
  'Account request received. An administrator will review it shortly.': 'تم استلام طلب الحساب. سيراجعه مسؤول النظام قريبًا.',
  'Sign-up is currently closed. Ask your administrator for an invitation.': 'التسجيل مغلق حاليًا. اطلب دعوة من مسؤول النظام.',
  'You must accept the terms to continue': 'يجب الموافقة على الشروط للمتابعة', 'Enter your full name': 'أدخل اسمك الكامل', 'Enter a valid email': 'أدخل بريدًا إلكترونيًا صحيحًا',
  'At least 3 characters': '3 أحرف على الأقل', 'Letters, numbers, dot, dash and underscore only': 'حروف وأرقام ونقطة وشرطة وشرطة سفلية فقط',
  'Password must be at least 10 characters': 'يجب ألا تقل كلمة المرور عن 10 أحرف', 'Password needs a lowercase letter': 'كلمة المرور تحتاج حرفًا صغيرًا',
  'Password needs an uppercase letter': 'كلمة المرور تحتاج حرفًا كبيرًا', 'Password needs a number': 'كلمة المرور تحتاج رقمًا',
  'Current password is incorrect': 'كلمة المرور الحالية غير صحيحة', 'Incorrect password': 'كلمة مرور غير صحيحة',
  'This reset link is invalid or has expired': 'رابط إعادة التعيين غير صالح أو منتهي الصلاحية',
  'If that account exists, a reset link has been sent.': 'إذا كان الحساب موجودًا، فقد أُرسل رابط إعادة التعيين.',
  'Campaign not found': 'الحملة غير موجودة', 'Client not found': 'العميل غير موجود', 'Audience not found': 'الجمهور غير موجود', 'Task not found': 'المهمة غير موجودة',
  'User not found': 'المستخدم غير موجود', 'Endpoint not found': 'المسار غير موجود', 'Record not found': 'السجل غير موجود',
  'Not available in the client portal': 'غير متاح في بوابة العملاء', 'Invalid or missing CSRF token': 'رمز الحماية مفقود أو غير صالح، أعد تحميل الصفحة',
  'You can only update tasks assigned to you': 'يمكنك تحديث المهام المسندة إليك فقط', 'You cannot change your own permissions': 'لا يمكنك تغيير صلاحياتك بنفسك',
  'You cannot change your own role or deactivate yourself': 'لا يمكنك تغيير دورك أو إيقاف حسابك بنفسك', 'At least one active administrator is required': 'يجب وجود مسؤول نظام نشط واحد على الأقل',
  'End date must be on or after the start date': 'يجب أن يكون تاريخ النهاية في تاريخ البداية أو بعده', 'Must be on or after the start date': 'يجب أن يكون في تاريخ البداية أو بعده',
  'File is too large': 'الملف كبير جدًا', 'Upload an .xlsx or .csv file': 'ارفع ملف ‎.xlsx أو ‎.csv', 'The file has no data rows': 'الملف لا يحتوي على صفوف بيانات',
  'Please choose an .xlsx or .csv file': 'يرجى اختيار ملف ‎.xlsx أو ‎.csv', 'No files uploaded': 'لم يتم رفع أي ملفات',
  'AI rate limit reached. Please wait a minute.': 'تم بلوغ حد استخدام الذكاء الاصطناعي. انتظر دقيقة.',
  'The assistant could not respond. Please try again.': 'تعذر على المساعد الرد. حاول مرة أخرى.',
  'AI_API_KEY is not set on the server.': 'لم يتم ضبط AI_API_KEY على الخادم.', 'Unavailable': 'غير متاح',
  'Passwords do not match': 'كلمتا المرور غير متطابقتين', 'Enter a valid email address': 'أدخل عنوان بريد إلكتروني صحيحًا',
  'Enter your email or username': 'أدخل بريدك الإلكتروني أو اسم المستخدم', 'Enter your password': 'أدخل كلمة المرور',
};
