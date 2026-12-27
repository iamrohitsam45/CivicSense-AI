import type { Language } from '@civicsense/shared-types';

interface Entry {
  slug: string;
  kind: 'PLATFORM_GUIDE' | 'PUBLIC_INFORMATION';
  url?: string;
  text: Record<Language, [title: string, body: string]>;
}
export const REVIEWED_AT = new Date('2026-12-27');

/** Kannada and Hindi text was machine-drafted and needs review by a fluent speaker before real use. */
export const KNOWLEDGE: Entry[] = [
  {
    slug: 'report-issue', kind: 'PLATFORM_GUIDE',
    text: {
      en: ['How to report a civic issue', 'To report an issue, open Report, add a photo or describe the problem by typing or speaking, then confirm the location on the map. CivicSense suggests a category, severity and department. Check the suggestion, change anything that is wrong, and submit. You will get a ticket number to track your complaint.'],
      kn: ['ನಾಗರಿಕ ಸಮಸ್ಯೆಯನ್ನು ವರದಿ ಮಾಡುವುದು ಹೇಗೆ', 'ಸಮಸ್ಯೆ ವರದಿ ಮಾಡಲು "Report" ತೆರೆಯಿರಿ, ಫೋಟೋ ಸೇರಿಸಿ ಅಥವಾ ಸಮಸ್ಯೆಯನ್ನು ಬರೆದು ಇಲ್ಲವೇ ಮಾತನಾಡಿ ವಿವರಿಸಿ, ನಂತರ ನಕ್ಷೆಯಲ್ಲಿ ಸ್ಥಳವನ್ನು ಖಚಿತಪಡಿಸಿ. CivicSense ವರ್ಗ, ತೀವ್ರತೆ ಮತ್ತು ಇಲಾಖೆಯನ್ನು ಸೂಚಿಸುತ್ತದೆ. ಸೂಚನೆಯನ್ನು ಪರಿಶೀಲಿಸಿ, ಬೇಕಾದರೆ ಬದಲಿಸಿ ದೂರು ಸಲ್ಲಿಸಿ. ದೂರಿನ ಸ್ಥಿತಿ ನೋಡಲು ಟಿಕೆಟ್ ಸಂಖ್ಯೆ ಸಿಗುತ್ತದೆ.'],
      hi: ['नागरिक समस्या की शिकायत कैसे दर्ज करें', 'शिकायत दर्ज करने के लिए "Report" खोलें, फ़ोटो जोड़ें या समस्या को लिखकर या बोलकर बताएँ, फिर नक्शे पर स्थान की पुष्टि करें। CivicSense श्रेणी, गंभीरता और विभाग सुझाता है। सुझाव जाँचें, ज़रूरत हो तो बदलें और शिकायत जमा करें। स्थिति देखने के लिए आपको टिकट नंबर मिलेगा।'],
    },
  },
  {
    slug: 'complaint-status', kind: 'PLATFORM_GUIDE',
    text: {
      en: ['Track a complaint: what each status means', 'A complaint moves through these statuses: Submitted, Under review, Verified, Assigned, In progress, Resolution submitted, Resolved and Closed. It can also be Rejected, linked as a Duplicate, Escalated or Reopened. Open Activity to see the timeline, or send me your ticket number while you are signed in.'],
      kn: ['ದೂರಿನ ಸ್ಥಿತಿ: ಪ್ರತಿ ಹಂತದ ಅರ್ಥ', 'ದೂರು ಈ ಹಂತಗಳಲ್ಲಿ ಸಾಗುತ್ತದೆ: ಸಲ್ಲಿಸಲಾಗಿದೆ, ಪರಿಶೀಲನೆಯಲ್ಲಿದೆ, ದೃಢೀಕರಿಸಲಾಗಿದೆ, ನಿಯೋಜಿಸಲಾಗಿದೆ, ಕೆಲಸ ನಡೆಯುತ್ತಿದೆ, ಪರಿಹಾರ ಸಲ್ಲಿಸಲಾಗಿದೆ, ಪರಿಹರಿಸಲಾಗಿದೆ, ಮುಚ್ಚಲಾಗಿದೆ. ದೂರಿನ ಸ್ಥಿತಿ ನೋಡಲು "Activity" ತೆರೆಯಿರಿ ಅಥವಾ ಸೈನ್ ಇನ್ ಆಗಿ ಟಿಕೆಟ್ ಸಂಖ್ಯೆ ಕಳುಹಿಸಿ.'],
      hi: ['शिकायत की स्थिति: हर चरण का मतलब', 'शिकायत इन चरणों से गुज़रती है: दर्ज, समीक्षा में, सत्यापित, सौंपी गई, कार्य जारी, समाधान जमा, हल हो गई और बंद। शिकायत की स्थिति देखने के लिए "Activity" खोलें या साइन इन करके अपना टिकट नंबर भेजें।'],
    },
  },
  {
    slug: 'departments', kind: 'PLATFORM_GUIDE',
    text: {
      en: ['Which department handles which problem', 'In CivicSense: Road Maintenance handles potholes and footpaths. Solid Waste Management handles garbage and illegal dumping. Water Supply handles leaks. Street Lighting handles streetlights. Storm Water Drains handles blocked drains and waterlogging. Traffic Engineering handles signals. Parks & Public Spaces handles parks. Public Infrastructure handles bridges, shelters and accessibility. These are simulated departments in this demonstration.'],
      kn: ['ಯಾವ ಸಮಸ್ಯೆಗೆ ಯಾವ ಇಲಾಖೆ', 'CivicSense ನಲ್ಲಿ: ರಸ್ತೆ ಗುಂಡಿ ಮತ್ತು ಪಾದಚಾರಿ ಮಾರ್ಗಕ್ಕೆ ರಸ್ತೆ ನಿರ್ವಹಣೆ ಇಲಾಖೆ, ಕಸಕ್ಕೆ ಘನತ್ಯಾಜ್ಯ ಇಲಾಖೆ, ನೀರಿನ ಸೋರಿಕೆಗೆ ನೀರು ಸರಬರಾಜು, ಬೀದಿ ದೀಪಕ್ಕೆ ಬೀದಿ ದೀಪ ಇಲಾಖೆ, ಚರಂಡಿ ಮತ್ತು ನೀರು ನಿಲ್ಲುವುದಕ್ಕೆ ಮಳೆನೀರು ಚರಂಡಿ ಇಲಾಖೆ. ಇವು ಪ್ರದರ್ಶನಕ್ಕಾಗಿ ರೂಪಿಸಿದ ಇಲಾಖೆಗಳು.'],
      hi: ['किस समस्या के लिए कौन सा विभाग', 'CivicSense में: गड्ढे और फुटपाथ के लिए सड़क रखरखाव विभाग, कचरा के लिए ठोस अपशिष्ट विभाग, पानी के रिसाव के लिए जल आपूर्ति, स्ट्रीट लाइट के लिए स्ट्रीट लाइटिंग विभाग, नाली और जलभराव के लिए वर्षा जल निकासी विभाग। ये इस प्रदर्शन के लिए बनाए गए विभाग हैं।'],
    },
  },
  {
    slug: 'privacy', kind: 'PLATFORM_GUIDE',
    text: {
      en: ['Privacy: who can see your report, photo and location', 'Your name is never shown publicly. The public map shows an approximate position, rounded to about 110 metres. Photos stay private unless you choose to share them, and even then they appear only after an administrator verifies the report. Location data inside the photo file is removed on upload. You can export your data or delete your account from Profile.'],
      kn: ['ಗೌಪ್ಯತೆ: ನಿಮ್ಮ ವರದಿ, ಫೋಟೋ ಮತ್ತು ಸ್ಥಳವನ್ನು ಯಾರು ನೋಡಬಹುದು', 'ನಿಮ್ಮ ಹೆಸರು ಸಾರ್ವಜನಿಕವಾಗಿ ಕಾಣುವುದಿಲ್ಲ. ಸಾರ್ವಜನಿಕ ನಕ್ಷೆಯಲ್ಲಿ ಅಂದಾಜು ಸ್ಥಳ ಮಾತ್ರ ಕಾಣುತ್ತದೆ. ನೀವು ಒಪ್ಪಿದರೆ ಮಾತ್ರ ಫೋಟೋ ಹಂಚಲಾಗುತ್ತದೆ. ಪ್ರೊಫೈಲ್‌ನಿಂದ ನಿಮ್ಮ ಮಾಹಿತಿ ಪಡೆಯಬಹುದು ಅಥವಾ ಖಾತೆ ಅಳಿಸಬಹುದು.'],
      hi: ['गोपनीयता: आपकी रिपोर्ट, फ़ोटो और स्थान कौन देख सकता है', 'आपका नाम सार्वजनिक रूप से नहीं दिखता। सार्वजनिक नक्शे पर केवल अनुमानित स्थान दिखता है। फ़ोटो तभी साझा होती है जब आप अनुमति दें। प्रोफ़ाइल से आप अपना डेटा डाउनलोड कर सकते हैं या खाता हटा सकते हैं।'],
    },
  },
  {
    slug: 'reopen-feedback', kind: 'PLATFORM_GUIDE',
    text: {
      en: ['Reopen a complaint or rate the resolution', 'If a problem marked Resolved is not really fixed, open the complaint, choose Reopen and say what is still wrong. You can do this for 30 days unless an administrator has changed the window. If it is fixed, rate the work from 1 to 5 and close the complaint.'],
      kn: ['ದೂರನ್ನು ಮತ್ತೆ ತೆರೆಯುವುದು ಅಥವಾ ರೇಟಿಂಗ್ ನೀಡುವುದು', 'ಪರಿಹರಿಸಲಾಗಿದೆ ಎಂದು ತೋರಿಸಿದರೂ ಸಮಸ್ಯೆ ಉಳಿದಿದ್ದರೆ, ದೂರನ್ನು ತೆರೆದು Reopen ಆಯ್ಕೆ ಮಾಡಿ ಕಾರಣ ಬರೆಯಿರಿ. ಸರಿಯಾಗಿದ್ದರೆ 1 ರಿಂದ 5 ರವರೆಗೆ ರೇಟಿಂಗ್ ನೀಡಿ.'],
      hi: ['शिकायत फिर से खोलें या समाधान को रेटिंग दें', 'अगर "हल हो गई" दिखने पर भी समस्या बनी हुई है, तो शिकायत खोलकर Reopen चुनें और कारण लिखें। ठीक हो गई हो तो 1 से 5 तक रेटिंग दें।'],
    },
  },
  {
    slug: 'duplicates-support', kind: 'PLATFORM_GUIDE',
    text: {
      en: ['Duplicate reports and supporting an existing complaint', 'If someone already reported the same problem nearby, you can support that complaint instead of filing a new one. Support helps administrators see how many people are affected. Linked duplicates are never deleted.'],
      kn: ['ನಕಲು ದೂರುಗಳು ಮತ್ತು ಬೆಂಬಲ', 'ಅದೇ ಸಮಸ್ಯೆಯನ್ನು ಬೇರೆಯವರು ಈಗಾಗಲೇ ವರದಿ ಮಾಡಿದ್ದರೆ ಹೊಸ ದೂರಿನ ಬದಲು ಆ ದೂರಿಗೆ ಬೆಂಬಲ ನೀಡಬಹುದು. ನಕಲು ದೂರುಗಳನ್ನು ಅಳಿಸುವುದಿಲ್ಲ.'],
      hi: ['डुप्लिकेट रिपोर्ट और समर्थन', 'अगर किसी ने पास में वही समस्या पहले ही दर्ज की है, तो नई शिकायत के बजाय उसका समर्थन करें। डुप्लिकेट शिकायतें कभी हटाई नहीं जातीं।'],
    },
  },
  {
    slug: 'city-helpline-1533', kind: 'PUBLIC_INFORMATION', url: 'https://dot.gov.in/node/18493',
    text: {
      en: ['Official city helpline 1533', 'The short code 1533 was allotted by the Department of Telecommunications as the Bengaluru city corporation helpline for citizen grievances. The city corporation has since been reorganised, so confirm current numbers with your corporation. CivicSense does not forward reports to it.'],
      kn: ['ನಗರದ ಅಧಿಕೃತ ಸಹಾಯವಾಣಿ 1533', 'ಬೆಂಗಳೂರು ನಗರ ಪಾಲಿಕೆಯ ನಾಗರಿಕ ದೂರುಗಳ ಸಹಾಯವಾಣಿಯಾಗಿ ದೂರಸಂಪರ್ಕ ಇಲಾಖೆ 1533 ಸಂಖ್ಯೆಯನ್ನು ನೀಡಿದೆ. ಪಾಲಿಕೆ ಮರುಸಂಘಟನೆಯಾಗಿರುವುದರಿಂದ ಪ್ರಸ್ತುತ ಸಂಖ್ಯೆಯನ್ನು ಖಚಿತಪಡಿಸಿಕೊಳ್ಳಿ. CivicSense ದೂರುಗಳನ್ನು ಅಲ್ಲಿಗೆ ಕಳುಹಿಸುವುದಿಲ್ಲ.'],
      hi: ['शहर की आधिकारिक हेल्पलाइन 1533', 'दूरसंचार विभाग ने 1533 नंबर बेंगलुरु नगर निगम की नागरिक शिकायत हेल्पलाइन के लिए आवंटित किया था। निगम का पुनर्गठन हो चुका है, इसलिए मौजूदा नंबर की पुष्टि करें। CivicSense वहाँ शिकायतें नहीं भेजता।'],
    },
  },
  {
    slug: 'water-1916', kind: 'PUBLIC_INFORMATION', url: 'https://www.deccanherald.com/india/karnataka/bengaluru/helplines-to-call-during-the-rains-1236107.html',
    text: {
      en: ['Water and sewage: BWSSB helpline 1916', 'The Bangalore Water Supply and Sewerage Board (BWSSB) handles water supply and sewage. News reports list 1916 as its helpline, including for overflowing sewage. Check the BWSSB website for current contact details.'],
      kn: ['ನೀರು ಮತ್ತು ಒಳಚರಂಡಿ: BWSSB ಸಹಾಯವಾಣಿ 1916', 'ನೀರು ಸರಬರಾಜು ಮತ್ತು ಒಳಚರಂಡಿಯನ್ನು BWSSB ನಿರ್ವಹಿಸುತ್ತದೆ. ಸುದ್ದಿ ವರದಿಗಳ ಪ್ರಕಾರ ಸಹಾಯವಾಣಿ 1916. ಪ್ರಸ್ತುತ ವಿವರಕ್ಕೆ BWSSB ಜಾಲತಾಣ ನೋಡಿ.'],
      hi: ['पानी और सीवर: BWSSB हेल्पलाइन 1916', 'पानी की आपूर्ति और सीवर BWSSB संभालता है। समाचार रिपोर्टों के अनुसार हेल्पलाइन 1916 है। मौजूदा जानकारी के लिए BWSSB की वेबसाइट देखें।'],
    },
  },
  {
    slug: 'electricity-1912', kind: 'PUBLIC_INFORMATION', url: 'https://www.deccanherald.com/india/karnataka/bengaluru/wires-hanging-hazardously-in-public-places-complain-here-1131056.html',
    text: {
      en: ['Hanging wires and power problems: BESCOM helpline 1912', 'BESCOM supplies electricity in Bengaluru. News reports list 1912 as its helpline, including for hanging wires and open junction boxes. Stay away from fallen wires.'],
      kn: ['ನೇತಾಡುವ ತಂತಿ ಮತ್ತು ವಿದ್ಯುತ್ ಸಮಸ್ಯೆ: BESCOM ಸಹಾಯವಾಣಿ 1912', 'ಬೆಂಗಳೂರಿಗೆ ವಿದ್ಯುತ್ ಪೂರೈಸುವುದು BESCOM. ಸುದ್ದಿ ವರದಿಗಳ ಪ್ರಕಾರ ಸಹಾಯವಾಣಿ 1912. ಬಿದ್ದ ತಂತಿಗಳಿಂದ ದೂರವಿರಿ.'],
      hi: ['लटकते तार और बिजली की समस्या: BESCOM हेल्पलाइन 1912', 'बेंगलुरु में बिजली BESCOM देता है। समाचार रिपोर्टों के अनुसार हेल्पलाइन 1912 है। गिरे हुए तारों से दूर रहें।'],
    },
  },
  {
    slug: 'city-governance', kind: 'PUBLIC_INFORMATION', url: 'https://prsindia.org/files/bills_acts/acts_states/karnataka/2025/Act36of2025KA.pdf',
    text: {
      en: ['Who runs the city: Greater Bengaluru Authority', 'The Greater Bengaluru Governance Act, 2024 established the Greater Bengaluru Authority to coordinate and supervise development of the area. In 2025 the former city corporation, BBMP, was split into five city corporations. Ward boundaries in this app are sample shapes, not official ones.'],
      kn: ['ನಗರ ಆಡಳಿತ: ಗ್ರೇಟರ್ ಬೆಂಗಳೂರು ಪ್ರಾಧಿಕಾರ', 'ಗ್ರೇಟರ್ ಬೆಂಗಳೂರು ಆಡಳಿತ ಕಾಯ್ದೆ, 2024 ಅಡಿಯಲ್ಲಿ ಗ್ರೇಟರ್ ಬೆಂಗಳೂರು ಪ್ರಾಧಿಕಾರ ಸ್ಥಾಪನೆಯಾಗಿದೆ. 2025ರಲ್ಲಿ BBMP ಐದು ನಗರ ಪಾಲಿಕೆಗಳಾಗಿ ವಿಭಜನೆಯಾಯಿತು. ಈ ಆ್ಯಪ್‌ನ ವಾರ್ಡ್ ಗಡಿಗಳು ಮಾದರಿ ಮಾತ್ರ.'],
      hi: ['शहर का प्रशासन: ग्रेटर बेंगलुरु अथॉरिटी', 'ग्रेटर बेंगलुरु गवर्नेंस एक्ट, 2024 के तहत ग्रेटर बेंगलुरु अथॉरिटी बनी। 2025 में BBMP को पाँच नगर निगमों में बाँटा गया। इस ऐप की वार्ड सीमाएँ केवल नमूना हैं।'],
    },
  },
  {
    slug: 'emergency-112', kind: 'PUBLIC_INFORMATION', url: 'https://112.gov.in',
    text: {
      en: ['Emergencies: call 112', 'For immediate danger, fire, injury or crime, call 112, the national emergency number. CivicSense is not monitored for emergencies.'],
      kn: ['ತುರ್ತು ಪರಿಸ್ಥಿತಿ: 112 ಗೆ ಕರೆ ಮಾಡಿ', 'ತಕ್ಷಣದ ಅಪಾಯ, ಬೆಂಕಿ, ಗಾಯ ಅಥವಾ ಅಪರಾಧವಿದ್ದರೆ ರಾಷ್ಟ್ರೀಯ ತುರ್ತು ಸಂಖ್ಯೆ 112 ಗೆ ಕರೆ ಮಾಡಿ.'],
      hi: ['आपातकाल: 112 पर कॉल करें', 'तत्काल खतरे, आग, चोट या अपराध की स्थिति में राष्ट्रीय आपातकालीन नंबर 112 पर कॉल करें।'],
    },
  },
];
