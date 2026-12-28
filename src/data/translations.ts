import type { Language } from '../types';
import { SI_DICTIONARY } from './siDictionary';

export const LANGUAGE_LABELS: Record<Language, string> = {
  en: 'English',
  si: 'සිංහල',
  ta: 'தமிழ்',
};

export const UI_STRINGS: Record<Language, Record<string, string>> = {
  en: {
    brand: 'MyClass',
    navFeatures: 'Features',
    navSolutions: 'Solutions',
    navPricing: 'Pricing',
    navHowItWorks: 'How It Works',
    navContact: 'Contact',
    login: 'Log In',
    getStarted: 'Get Started',
    heroTitle: 'Your Entire Tuition Business. One Smart Platform.',
    heroSubtitle:
      'Manage students, automate QR attendance, collect tuition fees in LKR, connect with parents, and grow your academy — all from one reliable platform built for Sri Lanka.',
    startTrial: 'Set Up Your Centre',
    exploreDemo: 'Open Workspace',
    trustLine: 'Built for individual tutors, growing academies, and multi-branch educational institutions.',
    dashboardTitle: 'Overview',
  },
  si: {
    brand: 'MyClass',
    navFeatures: 'විශේෂාංග',
    navSolutions: 'විසඳුම්',
    navPricing: 'මිල ගණන්',
    navHowItWorks: 'ක්‍රියා කරන ආකාරය',
    navContact: 'සම්බන්ධ වන්න',
    login: 'පිවිසෙන්න',
    getStarted: 'ආරම්භ කරන්න',
    heroTitle: 'ඔබේ සම්පූර්ණ ටියුෂන් ව්‍යාපාරය. එකම ස්මාර්ට් පද්ධතියකින්.',
    heroSubtitle:
      'ශිෂ්‍ය කළමනාකරණය, ස්වයංක්‍රීය QR පැමිණීම, රුපියල් (LKR) වලින් ගාස්තු එකතු කිරීම, දෙමාපිය සම්බන්ධතා සහ ආයතන වර්ධනය — ශ්‍රී ලංකාව වෙනුවෙන්ම නිර්මාණය කළ විශ්වාසනීය එකම පද්ධතියෙන්.',
    startTrial: 'ඔබේ ආයතනය සකසන්න',
    exploreDemo: 'වැඩබිම විවෘත කරන්න',
    trustLine: 'තනි ගුරුවරුන්, වර්ධනය වන ආයතන සහ බහු ශාඛා අධ්‍යාපන ආයතන සඳහා නිර්මාණය කර ඇත.',
    dashboardTitle: 'සාරාංශය',
  },
  ta: {
    brand: 'MyClass',
    navFeatures: 'அம்சங்கள்',
    navSolutions: 'தீர்வுகள்',
    navPricing: 'விலைகள்',
    navHowItWorks: 'செயல்படும் விதம்',
    navContact: 'தொடர்பு',
    login: 'உள்நுழைய',
    getStarted: 'தொடங்கவும்',
    heroTitle: 'உங்கள் முழு ட்யூஷன் வணிகமும். ஒரே ஸ்மார்ட் தளத்தில்.',
    heroSubtitle:
      'மாணவர் பதிவு, QR வருகைப் பதிவு, கட்டண வசூல், பெற்றோர் அறிவிப்புகள் மற்றும் தேர்வு மேலாண்மையை ஒரே தளத்தில் எளிதாக நிர்வகிக்கவும்.',
    startTrial: 'நிறுவனத்தை அமைக்கவும்',
    exploreDemo: 'பணியிடத்தைத் திற',
    trustLine: 'தனி ஆசிரியர்கள், சிறிய வகுப்புகள் மற்றும் பல கிளை கல்வி நிறுவனங்களுக்காக உருவாக்கப்பட்டது.',
    dashboardTitle: 'மேலோட்டம்',
  },
};

function translatePatternToSinhala(input: string): string | null {
  let m: RegExpMatchArray | null;

  if ((m = input.match(/^Grade (\d+)$/i))) {
    return `${m[1]} ශ්‍රේණිය`;
  }
  if ((m = input.match(/^(\d+) active$/i))) {
    return `සක්‍රිය ${m[1]}`;
  }
  if ((m = input.match(/^(\d+) branches?$/i))) {
    return `ශාඛා ${m[1]}`;
  }
  if ((m = input.match(/^(\d+) logs? recorded$/i))) {
    return `සටහන් ${m[1]} ක් වාර්තා වී ඇත`;
  }
  if ((m = input.match(/^(\d+) completed$/i))) {
    return `සම්පූර්ණ ${m[1]}`;
  }
  if ((m = input.match(/^(\d+) pending invoices?$/i))) {
    return `ගෙවිය යුතු බිල්පත් ${m[1]}`;
  }
  if ((m = input.match(/^Avg (\d+)%$/i))) {
    return `සාමාන්‍ය ${m[1]}%`;
  }
  if ((m = input.match(/^(\d+)% avg$/i))) {
    return `සාමාන්‍ය ${m[1]}%`;
  }
  if ((m = input.match(/^Showing (\d+)–(\d+) of (\d+)$/i))) {
    return `මුළු ${m[3]} න් ${m[1]}–${m[2]} පෙන්වයි`;
  }
  if ((m = input.match(/^Step (\d+) of (\d+) — (.+)$/i))) {
    return `පියවර ${m[1]} / ${m[2]} — ${tr(m[3], 'si')}`;
  }
  if ((m = input.match(/^Fee Collection Progress · (\d+)% collected$/i))) {
    return `ගාස්තු එකතු කිරීමේ ප්‍රගතිය · ${m[1]}% එකතු කර ඇත`;
  }
  if ((m = input.match(/^Live Local Workspace · Academic Year (.+)$/i))) {
    return `සජීවී වැඩබිම · අධ්‍යයන වර්ෂය ${m[1]}`;
  }
  if ((m = input.match(/^(.+) · Academic Year (.+)$/i))) {
    return `${m[1]} · අධ්‍යයන වර්ෂය ${m[2]}`;
  }
  if ((m = input.match(/^Local Workspace · (.+)$/i))) {
    return `ප්‍රාදේශීය වැඩබිම · ${tr(m[1], 'si')}`;
  }
  if ((m = input.match(/^Up to ([\d,]+) students · (\d+) branch(?:\(es\)|es)?$/i))) {
    return `සිසුන් ${m[1]} දක්වා · ශාඛා ${m[2]}`;
  }
  if ((m = input.match(/^Students limit: ([\d,]+)$/i))) {
    return `ශිෂ්‍ය සීමාව: ${m[1]}`;
  }
  if ((m = input.match(/^Teachers limit: ([\d,]+)$/i))) {
    return `ගුරු සීමාව: ${m[1]}`;
  }
  if ((m = input.match(/^Branches limit: ([\d,]+)$/i))) {
    return `ශාඛා සීමාව: ${m[1]}`;
  }
  if ((m = input.match(/^Storage: ([\d,]+) GB · SMS allowance: ([\d,]+)$/i))) {
    return `ගබඩා ඉඩ: ${m[1]} GB · SMS සීමාව: ${m[2]}`;
  }
  if ((m = input.match(/^Today: (\d+) scanned$/i))) {
    return `අද: ${m[1]} ක් ස්කෑන් කර ඇත`;
  }
  if ((m = input.match(/^(.+) due \(Entry Allowed\)$/i))) {
    return `${m[1]} හිඟයි (ඇතුළුවීමට අවසර ඇත)`;
  }
  if ((m = input.match(/^Total outstanding: (.+)$/i))) {
    return `මුළු හිඟ මුදල: ${m[1]}`;
  }
  if ((m = input.match(/^Invoices & Balance \((.+) due\)$/i))) {
    return `බිල්පත් සහ ශේෂය (${m[1]} හිඟයි)`;
  }
  if ((m = input.match(/^Attendance History \((\d+)%\)$/i))) {
    return `පැමිණීමේ ඉතිහාසය (${m[1]}%)`;
  }
  if ((m = input.match(/^(\d+) students? selected$/i))) {
    return `සිසුන් ${m[1]} ක් තෝරාගෙන ඇත`;
  }
  if ((m = input.match(/^(\d+) students?$/i))) {
    return `සිසුන් ${m[1]}`;
  }
  if ((m = input.match(/^(\d+) halls?$/i))) {
    return `ශාලා ${m[1]}`;
  }
  if ((m = input.match(/^(\d+) class(?:es)?$/i))) {
    return `පන්ති ${m[1]}`;
  }
  if ((m = input.match(/^(\d+) completions?$/i))) {
    return `සම්පූර්ණ කිරීම් ${m[1]}`;
  }
  if ((m = input.match(/^(\d+)\/(\d+) submitted$/i))) {
    return `${m[2]} න් ${m[1]} ක් භාර දී ඇත`;
  }
  if ((m = input.match(/^(\d+) scheduling conflict\(s\) detected\.$/i))) {
    return `කාලසටහන් ගැටුම් ${m[1]} ක් හමු විය.`;
  }
  if ((m = input.match(/^(Monthly|Annual) subscription disabled$/i))) {
    return m[1].toLowerCase() === 'monthly'
      ? 'මාසික දායකත්වය අක්‍රිය කර ඇත'
      : 'වාර්ෂික දායකත්වය අක්‍රිය කර ඇත';
  }
  if ((m = input.match(/^No (.+) notification templates configured yet$/i))) {
    return `${tr(m[1], 'si')} දැනුම්දීම් අච්චු තවමත් සකසා නොමැත`;
  }
  if ((m = input.match(/^Revenue Breakdown \(ARR (.+)\)$/i))) {
    return `ආදායම් විශ්ලේෂණය (වාර්ෂික ARR ${m[1]})`;
  }
  if ((m = input.match(/^Edit (.+)$/i))) {
    return `${m[1]} සංස්කරණය කරන්න`;
  }
  if ((m = input.match(/^Print Receipt \((.+)\)$/i))) {
    return `රිසිට්පත මුද්‍රණය කරන්න (${m[1]})`;
  }
  if ((m = input.match(/^Are you sure you want to remove (.+) from the roster\?$/i))) {
    return `ඔබට ${m[1]} ලැයිස්තුවෙන් ඉවත් කිරීමට අවශ්‍ය බව විශ්වාසද?`;
  }
  if ((m = input.match(/^Signed in as (.+)$/i))) {
    return `${m[1]} ලෙස පිවිසුණි`;
  }
  if ((m = input.match(/^Password reset email sent to (.+)\. Check your inbox\.$/i))) {
    return `මුරපදය යළි සැකසීමේ විද්‍යුත් තැපෑල ${m[1]} වෙත යවන ලදී. ඔබගේ Inbox පරීක්ෂා කරන්න.`;
  }
  if ((m = input.match(/^Thank you, (.+)\. Your enquiry has been recorded under Dashboard → Enquiries\.$/i))) {
    return `ස්තූතියි, ${m[1]}. ඔබගේ විමසීම පාලන පුවරුව → විමසීම් යටතේ සටහන් කරන ලදී.`;
  }
  if ((m = input.match(/^Your request for (.+) has been saved under Enquiries\.$/i))) {
    return `${tr(m[1], 'si')} සඳහා ඔබගේ ඉල්ලීම විමසීම් යටතේ සුරැකුණි.`;
  }
  if ((m = input.match(/^Updated centre status to (.+)\.$/i))) {
    return `ආයතන තත්ත්වය "${tr(m[1], 'si')}" ලෙස යාවත්කාලීන කරන ලදී.`;
  }
  if ((m = input.match(/^(Monthly|Annual) subscriptions (enabled|disabled) globally\.$/i))) {
    const cycle = m[1].toLowerCase() === 'monthly' ? 'මාසික' : 'වාර්ෂික';
    const state = m[2].toLowerCase() === 'enabled' ? 'සක්‍රිය කරන ලදී' : 'අක්‍රිය කරන ලදී';
    return `${cycle} දායකත්වයන් ගෝලීයව ${state}.`;
  }
  if ((m = input.match(/^Domain "(.+)" is not authorized in Firebase Console/i))) {
    return `"${m[1]}" වසම Firebase Console හි අනුමත වසම් ලැයිස්තුවේ නොමැත. එය එක් කර නැවත උත්සාහ කරන්න.`;
  }
  if ((m = input.match(/^Firebase reCAPTCHA check failed on "(.+)"/i))) {
    return `"${m[1]}" මත Firebase reCAPTCHA පරීක්ෂාව අසාර්ථක විය. වසම Firebase Authorized domains වෙත එක් කර ඇත්දැයි පරීක්ෂා කරන්න.`;
  }
  if ((m = input.match(/^Firebase reCAPTCHA could not initialize on "(.+)"/i))) {
    return `"${m[1]}" මත Firebase reCAPTCHA ආරම්භ කිරීමට නොහැකි විය. දෘශ්‍ය reCAPTCHA කොටුව උත්සාහ කරන්න.`;
  }
  if ((m = input.match(/^reCAPTCHA verification timed out or was blocked on "(.+)"/i))) {
    return `"${m[1]}" මත reCAPTCHA තහවුරු කිරීමේ කාලය ඉක්මවිය හෝ අවහිර විය. පහත දෘශ්‍ය reCAPTCHA කොටුව උත්සාහ කරන්න.`;
  }
  if (
    (m = input.match(
      /^Your registration for (.+) has been submitted for Platform Owner approval\. Verify the confirmation email sent to (.+) to activate Cloud Firestore sync\.$/i,
    ))
  ) {
    return `${m[1]} සඳහා ඔබගේ ලියාපදිංචිය වේදිකා හිමිකරුගේ අනුමැතිය සඳහා යොමු කර ඇත. Cloud Firestore සමමුහුර්තකරණය සක්‍රිය කිරීමට ${m[2]} වෙත එවූ තහවුරු කිරීමේ විද්‍යුත් තැපෑල පරීක්ෂා කරන්න.`;
  }
  if ((m = input.match(/^Recorded payment ([\w-]+) \((.+)\)$/i))) {
    return `ගෙවීම ${m[1]} (${m[2]}) සටහන් කරන ලදී`;
  }
  if ((m = input.match(/^Marked (.+) as (present|late|absent|excused) for (.+)$/i))) {
    return `${m[1]} (${m[3]}) — "${tr(m[2], 'si')}" ලෙස සටහන් කරන ලදී`;
  }
  if ((m = input.match(/^(\d+) active class(?:es)?$/i))) {
    return `සක්‍රිය පන්ති ${m[1]}`;
  }
  if ((m = input.match(/^Updated (.+)$/i))) {
    return `${m[1]} යාවත්කාලීන කරන ලදී`;
  }
  if ((m = input.match(/^Registered (.+) \(([\w-]+)\)$/i))) {
    return `${m[1]} (${m[2]}) ලියාපදිංචි කරන ලදී`;
  }
  if ((m = input.match(/^Removed (.+) from roster\.$/i))) {
    return `${m[1]} ලැයිස්තුවෙන් ඉවත් කරන ලදී.`;
  }
  if ((m = input.match(/^Set (\d+) selected students to inactive\.$/i))) {
    return `තෝරාගත් සිසුන් ${m[1]} ක් අක්‍රිය කරන ලදී.`;
  }
  if ((m = input.match(/^Old card deactivated\. New QR token ([\w-]+) assigned\.$/i))) {
    return `පැරණි කාඩ්පත අක්‍රිය කරන ලදී. නව QR ටෝකනය ${m[1]} පවරන ලදී.`;
  }
  if ((m = input.match(/^(.+)'s card marked as (active|lost|deactivated)\.$/i))) {
    return `${m[1]} ගේ කාඩ්පත "${tr(m[2], 'si')}" ලෙස සටහන් කරන ලදී.`;
  }
  if ((m = input.match(/^Duplicate scan prevented for (.+)\.$/i))) {
    return `${m[1]} සඳහා ද්විත්ව ස්කෑන් කිරීම වළක්වන ලදී.`;
  }
  if ((m = input.match(/^Marked (.+) present\.$/i))) {
    return `${m[1]} පැමිණි බව සටහන් කරන ලදී.`;
  }
  if ((m = input.match(/^Attendance corrected to (present|late|absent|excused) \(audit updated\)\.$/i))) {
    return `පැමිණීම "${tr(m[1], 'si')}" ලෙස නිවැරදි කරන ලදී.`;
  }
  if ((m = input.match(/^Created class "(.+)"\.$/i))) {
    return `"${m[1]}" පන්තිය නිර්මාණය කරන ලදී.`;
  }
  if ((m = input.match(/^Added lecturer (.+)\.$/i))) {
    return `දේශක ${m[1]} එක් කරන ලදී.`;
  }
  if ((m = input.match(/^Added staff member (.+)\.$/i))) {
    return `කාර්ය මණ්ඩල සාමාජික ${m[1]} එක් කරන ලදී.`;
  }
  if ((m = input.match(/^(.+) marked as (active|suspended)\.$/i))) {
    return `${m[1]} "${tr(m[2], 'si')}" ලෙස සටහන් කරන ලදී.`;
  }
  if ((m = input.match(/^Logged (WhatsApp|SMS|Email|In-App) broadcast for (\d+) recipient\(s\) in Delivery Logs\.$/i))) {
    return `ලබන්නන් ${m[2]} ක් සඳහා ${m[1]} ප්‍රචාරණය බෙදාහැරීමේ වාර්තා වෙත සටහන් කරන ලදී.`;
  }
  if ((m = input.match(/^Enquiry moved to (new|contacted|admitted|closed)\.$/i))) {
    return `විමසීම "${tr(m[1], 'si')}" තත්ත්වයට මාරු කරන ලදී.`;
  }
  if ((m = input.match(/^Up to ([\d,]+) students?$/i))) {
    return `සිසුන් ${m[1]} දක්වා`;
  }
  if ((m = input.match(/^Up to ([\d,]+) branch(?:\(es\)|es)?$/i))) {
    return `ශාඛා ${m[1]} දක්වා`;
  }
  if ((m = input.match(/^(Rs\.\s*[\d,]+)\s*\/\s*mo$/i))) {
    return `${m[1]} / මස`;
  }
  if ((m = input.match(/^(Rs\.\s*[\d,]+)\s*\/\s*yr$/i))) {
    return `${m[1]} / වසර`;
  }
  if ((m = input.match(/^(Rs\.\s*[\d,]+)\s+Paid$/i))) {
    return `${m[1]} ගෙවා ඇත`;
  }
  if ((m = input.match(/^(Rs\.\s*[\d,]+)\s+due$/i))) {
    return `${m[1]} හිඟයි`;
  }
  if ((m = input.match(/^Welcome,\s*(.+)$/i))) {
    return `සාදරයෙන් පිළිගනිමු, ${m[1]}`;
  }
  if ((m = input.match(/^Step (\d+)$/i))) {
    return `පියවර ${m[1]}`;
  }
  if ((m = input.match(/^Step (\d+):\s*(.+)$/i))) {
    return `පියවර ${m[1]}: ${tr(m[2], 'si')}`;
  }
  if ((m = input.match(/^Clears in (\d+)s$/i))) {
    return `තත්පර ${m[1]} න් මැකේ`;
  }
  if ((m = input.match(/^Close (.+)$/i))) {
    return `${tr(m[1], 'si')} වසන්න`;
  }
  if ((m = input.match(/^Edit Student \((.+)\)$/i))) {
    return `ශිෂ්‍යයා සංස්කරණය කරන්න (${m[1]})`;
  }
  if ((m = input.match(/^Next ID Preview:\s*(.+)$/i))) {
    return `ඊළඟ අංක පෙරදසුන: ${m[1]}`;
  }
  if ((m = input.match(/^Devices & Security\s*[—-]\s*(.+)$/i))) {
    return `උපාංග සහ ආරක්ෂාව — ${m[1]}`;
  }
  if ((m = input.match(/^Reset PIN\s*[—-]\s*(.+)$/i))) {
    return `PIN අංකය යළි සකසන්න — ${m[1]}`;
  }
  if ((m = input.match(/^Device Lock turned (ON|OFF)\.?$/i))) {
    return `උපාංග අගුල ${m[1].toUpperCase() === 'ON' ? 'සක්‍රිය' : 'අක්‍රිය'} කරන ලදී.`;
  }
  if ((m = input.match(/^Are you sure you want to permanently remove login access for (.+)\?$/i))) {
    return `${m[1]} සඳහා පිවිසුම් අවසරය ස්ථිරවම ඉවත් කිරීමට ඔබට විශ්වාසද?`;
  }
  if ((m = input.match(/^Good news:\s*(\d+)\s+staff backup record\(s\) are safely stored in Firebase and will appear for 1-click restore right after you publish the rules\.$/i))) {
    return `ශුභ ආරංචියක්: කාර්ය මණ්ඩල උපස්ථ වාර්තා ${m[1]} ක් Firebase හි ආරක්ෂිතව සුරැකී ඇති අතර නීති ප්‍රකාශයට පත් කළ වහාම 1-ක්ලික් ප්‍රතිස්ථාපනය සඳහා දිස්වනු ඇත.`;
  }
  if ((m = input.match(/^(\d+)\s+trusted$/i))) {
    return `විශ්වාසනීය ${m[1]}`;
  }
  if ((m = input.match(/^(\d+)\s+pending$/i))) {
    return `රැඳී සිටින ${m[1]}`;
  }
  if ((m = input.match(/^(\d+)\s+unpaid$/i))) {
    return `නොගෙවූ ${m[1]}`;
  }
  if ((m = input.match(/^(\d+)\s+paid$/i))) {
    return `ගෙවූ ${m[1]}`;
  }
  if ((m = input.match(/^(\d+)\s+present$/i))) {
    return `පැමිණි ${m[1]}`;
  }
  if ((m = input.match(/^(\d+)\s+absent$/i))) {
    return `නොපැමිණි ${m[1]}`;
  }
  if ((m = input.match(/^(\d+)\s+late$/i))) {
    return `ප්‍රමාද ${m[1]}`;
  }
  if ((m = input.match(/^(\d+)\s+marked$/i))) {
    return `සලකුණු කළ ${m[1]}`;
  }
  if ((m = input.match(/^(\d+)\s+unmarked$/i))) {
    return `සලකුණු නොකළ ${m[1]}`;
  }
  if ((m = input.match(/^(\d+)\s+assigned class(?:es)?$/i))) {
    return `පවරා ඇති පන්ති ${m[1]}`;
  }
  if ((m = input.match(/^(\d+)\s+checked in today$/i))) {
    return `අද ${m[1]} ක් පැමිණ ඇත`;
  }
  if ((m = input.match(/^(.+)\s+total$/i))) {
    return `මුළු ${m[1]}`;
  }
  if ((m = input.match(/^This Month Fees \((.+)\)$/i))) {
    return `මෙම මස ගාස්තු (${m[1]})`;
  }
  if ((m = input.match(/^Paid\s*·\s*(.+)$/i))) {
    return `ගෙවා ඇත · ${m[1]}`;
  }
  if ((m = input.match(/^Code\s+(.+)$/i))) {
    return `කේතය ${m[1]}`;
  }
  if ((m = input.match(/^Sri Lanka Time\s*\((.+)\)$/i))) {
    return `ශ්‍රී ලංකා වේලාව (${m[1]})`;
  }
  if ((m = input.match(/^Already checked in for\s+(.+)$/i))) {
    return `${m[1]} සඳහා දැනටමත් පැමිණීම සටහන් කර ඇත`;
  }
  if ((m = input.match(/^Already marked present today\s*(.*)$/i))) {
    return m[1] ? `අද දැනටමත් පැමිණි බව සටහන් කර ඇත ${m[1]}` : 'අද දැනටමත් පැමිණි බව සටහන් කර ඇත';
  }
  if ((m = input.match(/^Showing first (\d+) rows$/i))) {
    return `පළමු පේළි ${m[1]} පෙන්වයි`;
  }
  if ((m = input.match(/^Sort:\s*(.+)$/i))) {
    return `පෙළගැස්ම: ${tr(m[1], 'si')}`;
  }
  if ((m = input.match(/^Shift\s+(.+)$/i))) {
    return `මාරුව ${m[1]}`;
  }
  if ((m = input.match(/^Filter by\s+(.+)$/i))) {
    return `${tr(m[1], 'si')} අනුව පෙරන්න`;
  }
  if ((m = input.match(/^No (.+) found\.?$/i))) {
    return `${tr(m[1], 'si')} හමු නොවීය.`;
  }
  if ((m = input.match(/^(.+)\s+saved successfully\.?$/i))) {
    return `${tr(m[1], 'si')} සාර්ථකව සුරකින ලදී.`;
  }
  if ((m = input.match(/^Sent to\s+(.+)$/i))) {
    return `${m[1]} වෙත යවන ලදී`;
  }
  if ((m = input.match(/^Verified in\s+(.+)$/i))) {
    return `${m[1]} කින් තහවුරු විය`;
  }
  if ((m = input.match(/^e\.g\.\s*(.+)$/i))) {
    return `උදා: ${tr(m[1], 'si')}`;
  }
  if ((m = input.match(/^You have (\d+) payment receipt\(s\) awaiting Platform Owner approval\. Once approved, your due date updates automatically and any restriction is lifted\.$/i))) {
    return `වේදිකා හිමිකරුගේ අනුමැතිය බලාපොරොත්තු වන ගෙවීම් රිසිට්පත් ${m[1]} ක් ඔබ සතුව ඇත. අනුමත කළ පසු ඔබේ නියමිත දිනය ස්වයංක්‍රීයව යාවත්කාලීන වී සියලු සීමා ඉවත් වේ.`;
  }
  if ((m = input.match(/^Day (\d+):\s*Temporary Restriction$/i))) {
    return `දින ${m[1]}: තාවකාලික සීමා කිරීම`;
  }
  if ((m = input.match(/^Days (\d+)[–-](\d+)$/i))) {
    return `දින ${m[1]}–${m[2]}`;
  }
  if ((m = input.match(/^After Day (\d+)$/i))) {
    return `දින ${m[1]} ට පසු`;
  }
  if ((m = input.match(/^Cloud Firestore sync is paused until (.+) is verified\.$/i))) {
    return `${m[1]} තහවුරු කරන තෙක් Cloud Firestore සමමුහුර්තකරණය නතර කර ඇත.`;
  }
  if ((m = input.match(/^Mark (\d+) Remaining Present$/i))) {
    return `ඉතිරි ${m[1]} දෙනා පැමිණි බව සටහන් කරන්න`;
  }
  if ((m = input.match(/^Select all (\d+) matching$/i))) {
    return `ගැලපෙන සියලුම ${m[1]} දෙනා තෝරන්න`;
  }
  if ((m = input.match(/^Import (\d+) Students$/i))) {
    return `සිසුන් ${m[1]} දෙනා ආයාත කරන්න`;
  }
  if ((m = input.match(/^Provide a reason for rejecting (.+)'s receipt \(Ref:\s*(.+)\)\.$/i))) {
    return `${m[1]} ගේ රිසිට්පත (යොමුව: ${m[2]}) ප්‍රතික්ෂේප කිරීමට හේතුවක් සපයන්න.`;
  }
  if ((m = input.match(/^Payment is (\d+) days? overdue\. Only attendance marking, payment processing, and receipt upload are allowed until day (\d+)\.$/i))) {
    return `ගෙවීම දින ${m[1]} කින් කල් ඉකුත් වී ඇත. දින ${m[2]} දක්වා පැමිණීම සටහන් කිරීම, ගෙවීම් ලබාගැනීම සහ රිසිට්පත් උඩුගත කිරීමට පමණක් අවසර ඇත.`;
  }
  if ((m = input.match(/^Monthly payment is (\d+) days? overdue \(passed the (\d+)-day grace limit\)\. Upload your payment receipt to reactivate\.$/i))) {
    return `මාසික ගෙවීම දින ${m[1]} කින් කල් ඉකුත් වී ඇත (දින ${m[2]} සහන සීමාව ඉක්මවා ඇත). නැවත සක්‍රිය කිරීමට ඔබේ ගෙවීම් රිසිට්පත උඩුගත කරන්න.`;
  }
  if ((m = input.match(/^Monthly payment is (\d+) days? overdue\. Temporary restriction starts in (\d+) days?\.$/i))) {
    return `මාසික ගෙවීම දින ${m[1]} කින් කල් ඉකුත් වී ඇත. දින ${m[2]} කින් තාවකාලික සීමාව ආරම්භ වේ.`;
  }
  if ((m = input.match(/^Overdue \((\d+)d\)$/i))) {
    return `කල් ඉකුත් වී ඇත (දින ${m[1]})`;
  }
  if ((m = input.match(/^Due in (\d+)d$/i))) {
    return `දින ${m[1]} කින් ගෙවිය යුතුයි`;
  }
  if ((m = input.match(/^Your monthly subscription payment is due in (\d+) days? \((.+)\)\.$/i))) {
    return `ඔබේ මාසික දායකත්ව ගෙවීම දින ${m[1]} කින් (${m[2]}) ගෙවිය යුතුයි.`;
  }
  if ((m = input.match(/^Next monthly payment due on (.+) \((\d+) days? remaining\)\.$/i))) {
    return `ඊළඟ මාසික ගෙවීම ${m[1]} දිනට නියමිතයි (දින ${m[2]} ක් ඉතිරිව ඇත).`;
  }
  if ((m = input.match(/^NOT PAID!\s*(.+)\s+blocked from\s+(.+)\.$/i))) {
    return `ගෙවා නැත! ${m[1]} — ${m[2]} පන්තියට ඇතුළුවීම අවහිර කරන ලදී.`;
  }
  if ((m = input.match(/^Collected\s+(Rs\.\s*[\d,]+)\s+for\s+(\d+)\s+class(?:es)?\.$/i))) {
    return `පන්ති ${m[2]} ක් සඳහා ${m[1]} එකතු කරන ලදී.`;
  }
  if ((m = input.match(/^(\d+)\s+class(?:es)?\s+NOT PAID for\s+(.+)\.?$/i))) {
    return `${m[2]} සඳහා පන්ති ${m[1]} ක් ගෙවා නැත.`;
  }
  if ((m = input.match(/^(\d+)\s+more class(?:es)?\s+left to pay$/i))) {
    return `තවත් පන්ති ${m[1]} ක් ගෙවීමට ඉතිරිව ඇත`;
  }
  if ((m = input.match(/^(\d+)\s+enrolled class(?:es)?\s+loaded$/i))) {
    return `ඇතුළත් වූ පන්ති ${m[1]} ක් පූරණය විය`;
  }
  if ((m = input.match(/^Enrolled (.+) in (.+) locally\.$/i))) {
    return `${m[1]} — ${m[2]} පන්තියට ප්‍රාදේශීයව ඇතුළත් කරන ලදී.`;
  }
  if ((m = input.match(/^Enrolled (.+) in (.+)\.$/i))) {
    return `${m[1]} — ${m[2]} පන්තියට ඇතුළත් කරන ලදී.`;
  }
  if ((m = input.match(/^Removed (.+) from (.+)\.$/i))) {
    return `${m[1]} — ${m[2]} පන්තියෙන් ඉවත් කරන ලදී.`;
  }
  if ((m = input.match(/^Updated enrollment for (.+)\.$/i))) {
    return `${m[1]} සඳහා පන්ති ඇතුළත් කිරීම් යාවත්කාලීන කරන ලදී.`;
  }

  return null;
}

export function tr(text: string, lang: Language): string {
  if (!text || lang === 'en') return text;
  if (lang === 'si') {
    const trimmed = text.trim();
    if (!trimmed) return text;
    if (SI_DICTIONARY[trimmed]) return SI_DICTIONARY[trimmed];
    const lower = trimmed.toLowerCase();
    if (SI_DICTIONARY[lower]) return SI_DICTIONARY[lower];

    const patternHit = translatePatternToSinhala(trimmed);
    if (patternHit) return patternHit;

    // Safe trailing punctuation fallback (*, :, ..., …)
    const starMatch = trimmed.match(/^(.+?)\s*\*$/);
    if (starMatch) {
      const inner = starMatch[1].trim();
      const hit = SI_DICTIONARY[inner] || SI_DICTIONARY[inner.toLowerCase()] || translatePatternToSinhala(inner);
      if (hit) return `${hit} *`;
    }
    const colonMatch = trimmed.match(/^(.+?):$/);
    if (colonMatch) {
      const inner = colonMatch[1].trim();
      const hit = SI_DICTIONARY[inner] || SI_DICTIONARY[inner.toLowerCase()] || translatePatternToSinhala(inner);
      if (hit) return `${hit}:`;
    }
    const ellipsisMatch = trimmed.match(/^(.+?)(\.{3}|…)$/);
    if (ellipsisMatch) {
      const inner = ellipsisMatch[1].trim();
      const hit = SI_DICTIONARY[inner] || SI_DICTIONARY[inner.toLowerCase()] || translatePatternToSinhala(inner);
      if (hit) return `${hit}${ellipsisMatch[2]}`;
    }
  }
  return text;
}
