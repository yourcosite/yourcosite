// Förslag på inlägg för YourCoSites egna Facebook och Instagram.
// Nya förslag läggs till här (en post per inlägg, unikt inboxId) och hämtas
// in i adminvyn med knappen "Hämta nya förslag". Bilderna ligger i public/social/.
// Inget publiceras förrän du godkänner inlägget i Admin, Sociala medier.
export type SocialDraft = {
  inboxId: string;
  caption: string;
  imageUrl: string;
  firstComment?: string;
  suggestedAt?: string; // förslag på tid, ISO
};

export const SOCIAL_DRAFTS: SocialDraft[] = [
  {
    inboxId: "021-campaigns",
    caption:
      "New in YourCoSite: Campaigns.\n\nPut an offer or a message on your site and decide when it starts and when it ends. Pick from eight ways to show it: a top bar, a rolling text band, a box at the bottom, a big hero area, cards, a badge, crossing bands, or a box that slides in.\n\nYou write the texts yourself. Some of them can show a countdown to the end date. For the box that slides in, you choose how often the same person sees it.\n\nYou find it under Campaigns in the editor menu. Shown here with a made up barbershop.\n\nTry it at yourcosite.com\n\n#website #smallbusiness #webdesign #nocode",
    imageUrl: "https://www.yourcosite.com/social/021-campaigns.jpg",
    suggestedAt: "2026-12-07T17:30:00Z",
  },
  {
    inboxId: "022-menu",
    caption:
      "Keep your menu short and clear.\n\n1. Show only the pages people actually look for.\n2. Name them in plain words, like Prices and Contact.\n3. Put the most important page first and Contact last.\n\nWhen the menu is easy to read, visitors find what they came for.\n\nIn YourCoSite you reorder your pages in the Pages panel. Try it at yourcosite.com\n\n#websitetips #smallbusiness #webdesign #nocode",
    imageUrl: "https://www.yourcosite.com/social/022-menu.jpg",
    suggestedAt: "2026-12-08T17:30:00Z",
  },
  {
    inboxId: "023-holidays",
    caption:
      "Before the holidays: update your site.\n\n1. Change your opening hours for the days you are closed or open late.\n2. Add a short notice near the top, so nobody misses it.\n3. Take it down again when the holidays are over.\n\nA few minutes now saves you a lot of questions later.\n\nIn YourCoSite you just write it to Millie, in your own words. Shown with a made up barbershop.\n\nyourcosite.com\n\n#websitetips #smallbusiness #holidays #AI",
    imageUrl: "https://www.yourcosite.com/social/023-holidays.jpg",
    suggestedAt: "2026-12-09T17:30:00Z",
  },
  {
    inboxId: "024-ideas",
    caption:
      "Not sure what to ask for?\n\nOpen Tips in the YourCoSite editor and you will see examples of what Millie can do, sorted by topic: text, colors and style, layout, buttons and menu. Click an example and it lands in the message box. Change the words so they fit your site, and send.\n\nShown with a made up barbershop.\n\nTry it at yourcosite.com\n\n#website #smallbusiness #AI #nocode",
    imageUrl: "https://www.yourcosite.com/social/024-ideas.jpg",
    suggestedAt: "2026-12-11T17:30:00Z",
  },
  {
    inboxId: "025-people",
    caption:
      "Let your customers meet you.\n\n1. Add a photo of yourself or your team, taken where you work.\n2. Write a line or two about who you are and what you do best.\n3. Use first names. It makes it easier to get in touch.\n\nPeople like to know who they are dealing with, especially in a small business.\n\nThis is a team page in the YourCoSite editor, shown with a made up barbershop.\n\nyourcosite.com\n\n#websitetips #smallbusiness #aboutus #webdesign",
    imageUrl: "https://www.yourcosite.com/social/025-people.jpg",
    suggestedAt: "2026-12-13T17:30:00Z",
  },
  {
    inboxId: "031-emms-massage",
    caption:
      "Built with YourCoSite: Emm's massage in Borensberg.\n\nA calm photo of the treatment room, a warm welcome and a clear Book button, on desktop and on mobile. Emm built her site through a conversation, and it looks like her.\n\nTake a look at emmsmassage.se\n\nWant a site of your own? yourcosite.com\n\n#builtwithyourcosite #website #smallbusiness #madeinsweden",
    imageUrl: "https://www.yourcosite.com/social/031-emms-massage.jpg",
    suggestedAt: "2026-12-15T17:30:00Z",
  },
  {
    inboxId: "032-gota-hotell",
    caption:
      "Built with YourCoSite: Göta Hotell in Borensberg.\n\nA hotel by Göta Canal since 1908, with twelve rooms, a restaurant, catering and conference. Rooms, booking and the Christmas buffet all live on one site that works just as well on a phone.\n\nTake a look at gotahotell.se\n\nWant a site of your own? yourcosite.com\n\n#builtwithyourcosite #website #smallbusiness #madeinsweden",
    imageUrl: "https://www.yourcosite.com/social/032-gota-hotell.jpg",
    suggestedAt: "2026-12-17T17:30:00Z",
  },
  {
    inboxId: "033-book-on-page",
    caption:
      "Let guests book right on the page.\n\n1. Put the booking on its own page, and link to it from the menu and from a button at the top.\n2. Let people pick the treatment and a time in the same place, without leaving the site.\n3. Say what happens next. At Emm's massage a confirmation arrives by email.\n\nThe fewer steps between I want this and booked, the more visitors finish.\n\nShown here: the booking page at emmsmassage.se, built with YourCoSite.\n\nyourcosite.com\n\n#websitetips #smallbusiness #booking #webdesign",
    imageUrl: "https://www.yourcosite.com/social/033-book-on-page.jpg",
    suggestedAt: "2026-12-18T17:30:00Z",
  },
  {
    inboxId: "034-real-words",
    caption:
      "Let real guests speak.\n\n1. Ask a happy guest if you may quote them, and use their own words.\n2. Keep it short and specific. What did they do, and how did it feel?\n3. Put it on your start page, where new visitors land.\n\nOn gotahotell.se a guest writes: \"We had dinner on the veranda and watched the boats glide by in the evening sun. It was magical, and the staff did everything to make us feel at home.\" (Marie L., translated from Swedish.)\n\nBuilt with YourCoSite: yourcosite.com\n\n#websitetips #smallbusiness #hospitality #webdesign",
    imageUrl: "https://www.yourcosite.com/social/034-real-words.jpg",
    suggestedAt: "2026-12-20T17:30:00Z",
  },
  {
    inboxId: "041-mosaic",
    caption:
      "New in YourCoSite: a moving wall of your photos.\n\nPut a photo mosaic anywhere on your page, with or without a heading and text. Pick one of three layouts: a wide mosaic with text above, a mosaic with a glass card on top, or text beside the mosaic.\n\nYou find it under Templates and layouts in the editor, as Photo mosaic. Or just ask Millie. Shown here with a made up barbershop.\n\nTry it at yourcosite.com\n\n#website #smallbusiness #webdesign #nocode",
    imageUrl: "https://www.yourcosite.com/social/041-mosaic.jpg",
    suggestedAt: "2026-12-21T17:30:00Z",
  },
  {
    inboxId: "042-draft",
    caption:
      "New in YourCoSite: change your site without publishing.\n\nChoose Draft first, and your changes stay between you and the editor. Visitors keep seeing the published version until you press Publish changes. Prefer everything live straight away? Choose Publish directly instead.\n\nPerfect for when you rebuild a page or want to try something out. You can read about it under What is new in the editor, shown here with a made up barbershop.\n\nTry it at yourcosite.com\n\n#website #smallbusiness #webdesign #nocode",
    imageUrl: "https://www.yourcosite.com/social/042-draft.jpg",
    suggestedAt: "2026-12-23T17:30:00Z",
  },
  {
    inboxId: "043-faq",
    caption:
      "Answer questions before they are asked.\n\n1. Write down the three questions you get most often.\n2. Answer each one in a sentence or two, in plain words.\n3. Put them on your page in a short list, where people can open one at a time.\n\nVisitors find what they need without having to write to you, and you spend less time answering the same thing twice.\n\nShown here: a made up hair salon, built with YourCoSite, on desktop and on mobile.\n\nyourcosite.com\n\n#websitetips #smallbusiness #webdesign #customerservice",
    imageUrl: "https://www.yourcosite.com/social/043-faq.jpg",
    suggestedAt: "2026-12-26T17:30:00Z",
  },
  {
    inboxId: "044-emms-treatments",
    caption:
      "Built with YourCoSite: Emm's massage in Borensberg.\n\nThe treatments page opens with a warm photo of oil, candles and stones, and leads straight on to the list of treatments. It looks just as calm on a phone as on a computer.\n\nTake a look at emmsmassage.se\n\nWant a site of your own? yourcosite.com\n\n#builtwithyourcosite #website #smallbusiness #madeinsweden",
    imageUrl: "https://www.yourcosite.com/social/044-emms-treatments.jpg",
    suggestedAt: "2026-12-27T17:30:00Z",
  },
  {
    inboxId: "045-christmas",
    caption:
      "Merry Christmas from YourCoSite.\n\nThank you to everyone who has built a site with us this year. We wish you a calm and happy Christmas, and a good start to the new year.\n\nA few of the sites built with YourCoSite, from made up examples to real ones like emmsmassage.se and gotahotell.se.\n\nyourcosite.com\n\n#merrychristmas #smallbusiness #website #builtwithyourcosite",
    imageUrl: "https://www.yourcosite.com/social/045-christmas.jpg",
    suggestedAt: "2026-12-24T17:30:00Z",
  },
  {
    inboxId: "046-carl-johan",
    caption:
      "Built with YourCoSite: Restaurang Carl-Johan at Bergs slussar by Göta Canal.\n\nA big photo of the dining room, a clear badge that says booking is open, and a menu that leads straight to dining, events, parties and catering. It works just as well on a phone as on a computer.\n\nTake a look at restaurangcarljohan.se\n\nWant a site of your own? yourcosite.com\n\n#builtwithyourcosite #website #smallbusiness #madeinsweden",
    imageUrl: "https://www.yourcosite.com/social/046-carl-johan.jpg",
    suggestedAt: "2026-12-28T17:30:00Z",
  },
];
