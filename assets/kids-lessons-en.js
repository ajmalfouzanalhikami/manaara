/* Manara kids: English lesson bodies for the 14 lessons.
   When language is English (manaara-kids-lang = "en"), the lesson
   article body is swapped for the English version below; switching
   back to Malayalam reloads the page (kids-lang.js) and the original
   Malayalam HTML is also kept in memory for restore(). */
(function () {
  'use strict';
  var LESSONS = {
    'allahu': { title: 'Who is Allah?', html:
      '<p>Everything we see was made by Someone.</p>' +
      '<p>That tree. That bird. Your eyes. Your smile.</p>' +
      '<p>We call the One who made all of that <strong>Allah</strong>. Allah is the name of God.</p>' +
      '<h2>Only One</h2>' +
      '<p>Allah is only One. There are not two. He has no son and no daughter. Nobody made Him.</p>' +
      '<p>He does not sleep. He never gets tired. He is everywhere, but He is not like us.</p>' +
      '<h2>He Sees and He Hears</h2>' +
      '<p>Even when you are alone in a room, He hears you.</p>' +
      '<p>So when you do something good, even if nobody saw it, He saw it.</p>' +
      '<h2>A Small Dua</h2>' +
      '<p>O Allah, please help me.</p>' +
      '<p>You do not need a special time to say this. Walking, sitting, or lying down — you can say it any time.</p>' },
    'nabiyodu': { title: 'Our Prophet', html:
      '<p>A city. Makkah.</p>' +
      '<p>A baby was born there. His name was <strong>Muhammad</strong>.</p>' +
      '<p>When he was small, he lost his father and his mother. His grandfather looked after him. Then his grandfather passed away too. A relative took care of him.</p>' +
      '<h2>The Truthful One</h2>' +
      '<p>People called him <strong>Al-Amin</strong>. It means “the trustworthy one”.</p>' +
      '<p>He never told a lie. He kept his word. If you gave him something to keep safe, he gave it back.</p>' +
      '<h2>At Forty Years Old</h2>' +
      '<p>He often sat in a cave. The cave of Hira.</p>' +
      '<p>One day, a voice came there: “Read.”</p>' +
      '<p>It was the angel <strong>Jibreel</strong>. That is where the Qur’an began to come from.</p>' +
      '<h2>What Was He Like?</h2>' +
      '<p>He would smile. When he saw children, he would stop and talk to them. He helped with the work at home. He never insulted anyone.</p>' +
      '<p>When we say his name, we say “ﷺ”. It means: may Allah show mercy to him.</p>' },
    'anju-karyangal': { title: 'The Five Things', html:
      '<p>A house needs pillars. Without them, the house will not stand.</p>' +
      '<p>Islam has five pillars. All five are small to say, but they are big things.</p>' +
      '<h2>One: Shahada</h2>' +
      '<p>Saying: “There is no god but Allah, and Muhammad is His Messenger.”</p>' +
      '<p>It means: I will worship Allah alone.</p>' +
      '<h2>Two: Prayer</h2>' +
      '<p>Five times a day. Morning, midday, afternoon, after sunset, and night.</p>' +
      '<h2>Three: Zakat</h2>' +
      '<p>Giving a small part of the money you have to people who need it.</p>' +
      '<h2>Four: Fasting</h2>' +
      '<p>Not eating during the day in the month of Ramadan. It is not compulsory for children.</p>' +
      '<h2>Five: Hajj</h2>' +
      '<p>The pilgrimage to Makkah for those who are able. Only once in a lifetime.</p>' },
    'quran': { title: 'The Qur’an', html:
      '<p>A book. Written in Arabic.</p>' +
      '<p>That is the <strong>Qur’an</strong>. It is the word of Allah.</p>' +
      '<h2>How Did It Come?</h2>' +
      '<p>The angel Jibreel came and told the words to Prophet Muhammad ﷺ. He told them to the people. They remembered them and wrote them down.</p>' +
      '<p>Even today, they are the very same words.</p>' +
      '<h2>Why Read It?</h2>' +
      '<p>It tells us how to live. What is good, and what is wrong.</p>' +
      '<h2>How Should We Handle It?</h2>' +
      '<p>Wash your hands before reading.</p>' +
      '<p>Do not put anything on top of the big book.</p>' +
      '<p>Be careful when you put it on the floor; do not step on it.</p>' +
      '<h2>A Small Phrase</h2>' +
      '<p>“Bismillahir Rahmanir Raheem.”</p>' +
      '<p>It means: In the name of Allah, the Most Merciful.</p>' +
      '<p>You can say it when you start something: when eating, or when starting to study.</p>' },
    'namaskaram': { title: 'Prayer (Salah)', html:
      '<p>To tell someone something, you need to meet them.</p>' +
      '<p>We cannot meet Allah face to face. But we can talk to Him. That is <strong>prayer</strong>.</p>' +
      '<h2>First, Wash</h2>' +
      '<p>Wash your face. Wash your hands. Wipe your head. Wash your feet.</p>' +
      '<p>This is called <strong>wudu</strong>.</p>' +
      '<h2>Stand</h2>' +
      '<p>Stand facing the <strong>qibla</strong>. The qibla is towards Makkah.</p>' +
      '<p>Keep the intention in your heart: I am praying for Allah.</p>' +
      '<h2>Say</h2>' +
      '<p>“Allahu Akbar.”</p>' +
      '<p>It means: Allah is the Greatest.</p>' +
      '<h2>Bow and Prostrate</h2>' +
      '<p>Bowing is called <strong>ruku</strong>.</p>' +
      '<p>Putting your forehead on the ground is called <strong>sujood</strong>.</p>' +
      '<p>Together, that is one <strong>rak‘ah</strong>. A prayer has two, three, or four rak‘ahs.</p>' },
    'swabhavam': { title: 'Good Character', html:
      '<p>Remember one thing: who is a good person?</p>' +
      '<p>Not the one with money. Not the one who lives in a big house.</p>' +
      '<p>The one with good character.</p>' +
      '<h2>Small Things</h2>' +
      '<p>Telling the truth.</p>' +
      '<p>Keeping your word.</p>' +
      '<p>Helping your mother and father.</p>' +
      '<p>Not getting angry when you lose a game.</p>' +
      '<p>Not blaming others.</p>' +
      '<h2>One Thing</h2>' +
      '<p>One day, a man told a small lie.</p>' +
      '<p>Then another lie to hide it. Then another one.</p>' +
      '<p>In the end, nobody believed him.</p>' +
      '<p>Even a small lie can grow big.</p>' +
      '<h2>One Saying</h2>' +
      '<p>Our Prophet ﷺ said: The best of you is the one with the best character.</p>' +
      '<p>It is not an exam. It is a small thing you can do every day.</p>' },
    'arabi': { title: 'Arabic Letters', html:
      '<p>The Qur’an is in Arabic.</p>' +
      '<p>So if you know the Arabic letters, you can read the Qur’an.</p>' +
      '<h2>Right to Left</h2>' +
      '<p>Malayalam and English are written from left to right.</p>' +
      '<p>Arabic is the opposite: from right to left.</p>' +
      '<h2>Some Letters</h2>' +
      '<p>ا (Alif)</p><p>ب (Ba)</p><p>ت (Ta)</p><p>س (Seen)</p><p>م (Meem)</p><p>ن (Noon)</p>' +
      '<p>When these join together, they make words.</p>' +
      '<h2>Small Vowel Marks</h2>' +
      '<p>A small mark comes above or below a letter. It decides the sound.</p>' +
      '<p>A (fatha), I (kasra), U (damma).</p>' +
      '<h2>How to Learn</h2>' +
      '<p>Five letters every day. Read out loud. Listen and repeat with a teacher.</p>' +
      '<p>Slowly is fine. Just do not stop.</p>' },
    'nomb': { title: 'Fasting', html:
      '<p>One day, you eat in the morning.</p>' +
      '<p>Then the sun rises. After that, you do not eat or drink.</p>' +
      '<p>When the sun sets, you can eat again.</p>' +
      '<p>That is <strong>fasting</strong>.</p>' +
      '<h2>Why?</h2>' +
      '<p>To know how hunger feels. To remember people who have no food.</p>' +
      '<p>And to teach your heart: I can do it, I will wait.</p>' +
      '<h2>Should Children Fast?</h2>' +
      '<p>It is not compulsory. It is compulsory for grown-ups.</p>' +
      '<p>But some children happily fast for half a day. That is good.</p>' +
      '<h2>Ramadan</h2>' +
      '<p>There is a month called <strong>Ramadan</strong>. We fast all through it.</p>' +
      '<p>At its end comes a festival. That is <strong>Eid</strong>.</p>' },
    'dua': { title: 'My Duas', html:
      '<p>Dua is talking to Allah.</p>' +
      '<p>There are some small duas to say every day. Let us learn them.</p>' +
      '<h2>When Going to Sleep</h2>' +
      '<p lang="ar" dir="rtl">بِاسْمِكَ اللَّهُمَّ أَمُوتُ وَأَحْيَا</p>' +
      '<p>Bismika Allahumma amootu wa ahya.</p>' +
      '<p>Meaning: O Allah, in Your name I sleep, and in Your name I wake up. (Bukhari)</p>' +
      '<h2>When Waking Up</h2>' +
      '<p lang="ar" dir="rtl">الْحَمْدُ لِلَّهِ الَّذِي أَحْيَانَا بَعْدَ مَا أَمَاتَنَا وَإِلَيْهِ النُّشُورُ</p>' +
      '<p>Alhamdu lillahil-ladhi ahyana ba‘da ma amatana wa ilayhin-nushoor.</p>' +
      '<p>Meaning: Praise be to Allah, who woke us up after sleep. (Bukhari)</p>' +
      '<h2>Before Eating</h2>' +
      '<p lang="ar" dir="rtl">بِسْمِ اللَّهِ</p>' +
      '<p>Bismillah. Meaning: In the name of Allah.</p>' +
      '<p>If you forget, say it when you remember: Bismillahi fee awwalihi wa aakhirihi — in the name of Allah at its beginning and its end. (Abu Dawud, Tirmidhi)</p>' +
      '<h2>After Eating</h2>' +
      '<p lang="ar" dir="rtl">الْحَمْدُ لِلَّهِ الَّذِي أَطْعَمَنِي هَذَا وَرَزَقَنِيهِ مِنْ غَيْرِ حَوْلٍ مِنِّي وَلَا قُوَّةٍ</p>' +
      '<p>Alhamdu lillahil-ladhi at‘amani hadha wa razaqanihi min ghayri hawlin minni wa la quwwah.</p>' +
      '<p>Meaning: Praise be to Allah, who gave me this food. (Tirmidhi, Abu Dawud)</p>' +
      '<h2>When Leaving Home</h2>' +
      '<p lang="ar" dir="rtl">بِسْمِ اللَّهِ تَوَكَّلْتُ عَلَى اللَّهِ وَلَا حَوْلَ وَلَا قُوَّةَ إِلَّا بِاللَّهِ</p>' +
      '<p>Bismillahi tawakkaltu ‘alallahi wa la hawla wa la quwwata illa billah.</p>' +
      '<p>Meaning: In the name of Allah; I place my trust in Allah. (Abu Dawud, Tirmidhi)</p>' +
      '<p>Learn one dua a day. Slowly, you will remember them all.</p>' +
      '<h2>Small Questions</h2>' +
      '<p>One answer for each question. It is okay to get it wrong.</p>' +
      '<ol><li>What do we say before eating?<ul><li>Bismillah</li><li>Allahu Akbar</li><li>Subhanallah</li></ul></li>' +
      '<li>What should we do first when we wake up?<ul><li>Go and play</li><li>Praise Allah</li><li>Eat food</li></ul></li>' +
      '<li>What is dua?<ul><li>A song</li><li>A story</li><li>Talking to Allah</li></ul></li></ol>' },
    'kalima': { title: 'The Kalima', html:
      '<p>There is a sentence. By saying it, a person becomes a Muslim.</p>' +
      '<p>It is called the kalima.</p>' +
      '<h2>The Kalima</h2>' +
      '<p lang="ar" dir="rtl">لَا إِلَٰهَ إِلَّا اللَّهُ مُحَمَّدٌ رَسُولُ اللَّهِ</p>' +
      '<p>La ilaha illallah, Muhammadur Rasulullah.</p>' +
      '<h2>Meaning</h2>' +
      '<p>First part: There is no one worthy of worship except Allah.</p>' +
      '<p>Second part: Muhammad ﷺ is the Messenger of Allah.</p>' +
      '<h2>What Does It Mean in Our Life?</h2>' +
      '<p>We worship Allah alone. We walk on the path the Prophet ﷺ taught.</p>' +
      '<p>It is not just words. We must believe it in our hearts. And show it in our lives.</p>' +
      '<h2>Some Other Words</h2>' +
      '<p>Subhanallah — Allah is Pure.</p>' +
      '<p>Alhamdulillah — Praise be to Allah.</p>' +
      '<p>Allahu Akbar — Allah is the Greatest.</p>' +
      '<p>Allah loves it when we say these words.</p>' +
      '<h2>Small Questions</h2>' +
      '<p>One answer for each question. It is okay to get it wrong.</p>' +
      '<ol><li>What does the first part of the kalima mean?<ul><li>Allah is Great</li><li>None is worthy of worship except Allah</li><li>Praise be to Allah</li></ul></li>' +
      '<li>Who is Muhammad ﷺ?<ul><li>The Messenger of Allah</li><li>A king</li><li>A poet</li></ul></li>' +
      '<li>What does Alhamdulillah mean?<ul><li>Allah is Pure</li><li>Allah is Great</li><li>Praise be to Allah</li></ul></li></ol>' },
    'masjid': { title: 'Manners in the Masjid', html:
      '<p>The masjid is the house of Allah.</p>' +
      '<p>There we pray. We read the Qur’an. We learn good things.</p>' +
      '<p>Behaving well in the masjid is called adab (good manners).</p>' +
      '<h2>When Entering</h2>' +
      '<p>Come after making wudu. Wear clean clothes.</p>' +
      '<p>Step in with your right foot. Say: Bismillah.</p>' +
      '<p>Leave your shoes outside.</p>' +
      '<h2>Inside</h2>' +
      '<p>Walk slowly. Do not run.</p>' +
      '<p>Do not talk loudly. Other people are praying.</p>' +
      '<p>When you sit, you can pray two rak‘ahs. That is called tahiyyat.</p>' +
      '<h2>When the Adhan Is Called</h2>' +
      '<p>When you hear the adhan (the call to prayer), stay quiet. Repeat softly what the mu’adhdhin says.</p>' +
      '<h2>When Leaving</h2>' +
      '<p>Step out with your left foot.</p>' +
      '<p>Keep the masjid clean. Do not throw litter.</p>' +
      '<p>Allah loves a child who loves the masjid.</p>' +
      '<h2>Small Questions</h2>' +
      '<p>One answer for each question. It is okay to get it wrong.</p>' +
      '<ol><li>Which foot do we step in with first?<ul><li>Left foot</li><li>Right foot</li><li>Both together</li></ul></li>' +
      '<li>What should we not do in the masjid?<ul><li>Walk slowly</li><li>Talk loudly</li><li>Pray</li></ul></li>' +
      '<li>Whose house is the masjid?<ul><li>Allah’s</li><li>The imam’s</li><li>Ours</li></ul></li></ol>' },
    'mathapithakkal': { title: 'Mother and Father', html:
      '<p>Who loves us the most?</p>' +
      '<p>Mother and father.</p>' +
      '<p>When we were small, mother carried us. Father brought us food. Both of them stayed awake for us.</p>' +
      '<h2>Allah Says</h2>' +
      '<p>Allah says in the Qur’an: Be good to your parents. Do not even say ‘uff’ to them (Al-Isra 17:23).</p>' +
      '<p>‘Uff’ is a small word that shows annoyance. Do not even say that.</p>' +
      '<h2>How Can We Help?</h2>' +
      '<p>When they call, come running.</p>' +
      '<p>Do small jobs at home. Fetch things for them.</p>' +
      '<p>Listen when they speak. Do not interrupt.</p>' +
      '<p>Say salam to them. Smile at them.</p>' +
      '<h2>Make Dua for Them</h2>' +
      '<p>O Allah, have mercy on my mother and father, just as they raised me when I was small.</p>' +
      '<p>This dua is in the Qur’an (17:24).</p>' +
      '<p>Allah is pleased with a child who makes mother and father happy.</p>' +
      '<h2>Small Questions</h2>' +
      '<p>One answer for each question. It is okay to get it wrong.</p>' +
      '<ol><li>Which word did Allah tell us not to say to our parents?<ul><li>Salam</li><li>Uff</li><li>Okay</li></ul></li>' +
      '<li>What should we do when mother and father call?<ul><li>Not listen</li><li>Come running</li><li>Come later</li></ul></li>' +
      '<li>What should we do for our parents?</li></ol>' },
    'nooh': { title: 'The Story of Prophet Nooh (AS)', html:
      '<p>Long, long ago there was a prophet. His name was Nooh (AS).</p>' +
      '<p>The people of his land worshipped idols. Nooh (AS) told them: Worship Allah alone.</p>' +
      '<h2>Many, Many Years</h2>' +
      '<p>Nooh (AS) called them for many years. The Qur’an says he lived among them for more than nine centuries (Al-‘Ankabut 29:14).</p>' +
      '<p>But only a few people believed. The others laughed. They made fun of him.</p>' +
      '<h2>Build a Ship</h2>' +
      '<p>Allah told Nooh (AS) to build a big ship.</p>' +
      '<p>People laughed when they saw a ship being built on land. Nooh (AS) kept working.</p>' +
      '<h2>The Water Came</h2>' +
      '<p>One day, rain fell from the sky. Water rose from the earth.</p>' +
      '<p>The believers boarded the ship. A pair of every animal was taken aboard too (Hud 11:40).</p>' +
      '<p>The water rose as high as mountains. Those who did not believe drowned. Nooh’s (AS) son did not believe either; he drowned too (11:42–43).</p>' +
      '<h2>Land Again</h2>' +
      '<p>Allah stopped the rain. The water went down. The ship rested on Mount Judi (11:44).</p>' +
      '<p>Nooh (AS) and the believers came out safely.</p>' +
      '<h2>What the Story Tells Us</h2>' +
      '<p>Even if people laugh, do not stop doing good.</p>' +
      '<p>Allah saves those who believe in Him.</p>' +
      '<h2>Small Questions</h2>' +
      '<p>One answer for each question. It is okay to get it wrong.</p>' +
      '<ol><li>What did Nooh (AS) build?<ul><li>A house</li><li>A ship</li><li>A bridge</li></ul></li>' +
      '<li>Who was taken aboard the ship?<ul><li>The believers and pairs of animals</li><li>Only the king</li><li>Nobody</li></ul></li>' +
      '<li>What is the name of the mountain where the ship rested?<ul><li>Hira</li><li>Judi</li><li>Uhud</li></ul></li></ol>' },
    'wudu': { title: 'Let Us Make Wudu', html:
      '<p>Before we pray, we must be clean.</p>' +
      '<p>That washing with water is called wudu.</p>' +
      '<h2>Let Us Start</h2>' +
      '<p>First say: Bismillah. We begin in the name of Allah.</p>' +
      '<p>Wash both hands. Rinse your mouth with water. Put water in your nose and blow it out.</p>' +
      '<h2>Face and Arms</h2>' +
      '<p>Wash your whole face.</p>' +
      '<p>Then wash your right arm up to the elbow. Do the same with the left arm.</p>' +
      '<h2>Head and Feet</h2>' +
      '<p>Wipe your head with wet hands. Wipe your ears too.</p>' +
      '<p>Finally, wash your right foot up to the ankle. Do the same with the left foot.</p>' +
      '<h2>Why Wudu?</h2>' +
      '<p>Allah loves cleanliness. When we make wudu, we become clean. Our hearts wake up too.</p>' +
      '<p>The Prophet ﷺ said: Cleanliness is half of faith (Muslim).</p>' +
      '<p>Do not waste water. A little water is enough.</p>' +
      '<h2>Small Questions</h2>' +
      '<p>One answer for each question. It is okay to get it wrong.</p>' +
      '<ol><li>What is the washing with water before prayer called?<ul><li>Wudu</li><li>Ruku</li><li>Sujood</li></ul></li>' +
      '<li>What do we say first when starting wudu?<ul><li>Allahu Akbar</li><li>Bismillah</li><li>Alhamdulillah</li></ul></li>' +
      '<li>What is washed last in wudu?</li></ol>' }
  };

  function lang() {
    try { return JSON.parse(localStorage.getItem('manaara-kids-lang')) || 'ml'; }
    catch (e) { return 'ml'; }
  }
  function slug() {
    var m = location.pathname.match(/\/kids\/([^\/]+)\/?$/);
    return m ? m[1] : null;
  }
  var original = null, applied = false;
  function apply() {
    if (applied || lang() !== 'en') return false;
    var s = slug(), lesson = s && LESSONS[s];
    var main = document.querySelector('main.k-article');
    if (!lesson || !main) return false;
    var h1 = main.querySelector('h1');
    if (!h1) return false;
    original = main.innerHTML;
    /* remove body nodes between h1 and the quiz/pager */
    var node = h1.nextSibling;
    while (node) {
      var next = node.nextSibling;
      if (node.nodeType === 1 && (node.classList.contains('ex') ||
          node.classList.contains('k-pager'))) break;
      main.removeChild(node);
      node = next;
    }
    h1.textContent = lesson.title;
    var wrap = document.createElement('div');
    wrap.className = 'k-lesson-en';
    wrap.setAttribute('data-no-i18n', '1');
    wrap.innerHTML = lesson.html;
    var anchor = main.querySelector('.ex, .k-pager');
    if (anchor) main.insertBefore(wrap, anchor); else main.appendChild(wrap);
    document.title = lesson.title + ' | Manara Kids';
    applied = true;
    return true;
  }
  function restore() {
    var main = document.querySelector('main.k-article');
    if (applied && main && original != null) {
      main.innerHTML = original;
      applied = false;
      return true;
    }
    return false;
  }
  window.ManaaraKidsLessonsEn = { lessons: LESSONS, apply: apply, restore: restore };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', apply);
  } else { apply(); }
})();
