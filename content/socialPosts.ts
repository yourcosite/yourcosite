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
    inboxId: "001-welcome",
    caption:
      "Meet YourCoSite.\n\nYour website, built through a conversation.\n\nTell us about your business, show us what you like, and Millie builds your site. Need a change later? Just ask, like you would ask a colleague.\n\nText, photos, languages and bookings, all by chatting.\n\nTry it at yourcosite.com\n\n#website #smallbusiness #AI #webdesign #madeinsweden",
    imageUrl: "https://www.yourcosite.com/social/001-welcome.jpg",
  },
  {
    inboxId: "002-photos",
    caption:
      "Your photos do the talking.\n\n1. Shoot near a window. Soft daylight beats any flash.\n2. Show real people and real places, not stock.\n3. Keep one look across the site: same light, same colors.\n\nA website with a few honest, well lit photos feels more trustworthy than one full of perfect stock images.\n\nYour site, built through a conversation: yourcosite.com\n\n#websitetips #smallbusiness #photography #webdesign",
    imageUrl: "https://www.yourcosite.com/social/002-photos.jpg",
    suggestedAt: "2026-11-18T17:30:00Z",
  },
  {
    inboxId: "003-sentence",
    caption:
      "Say what you do in one sentence.\n\n1. Start with what you offer and who it is for.\n2. Put it at the very top of your homepage.\n3. Read it out loud. If it sounds like a brochure, rewrite it.\n\nVisitors decide in seconds whether they are in the right place. Make it easy for them.\n\nYour site, built through a conversation: yourcosite.com\n\n#websitetips #smallbusiness #copywriting #webdesign",
    imageUrl: "https://www.yourcosite.com/social/003-sentence.jpg",
    suggestedAt: "2026-11-20T17:30:00Z",
  },
  {
    inboxId: "004-ask",
    caption:
      "Changing your site? Just ask.\n\nWith YourCoSite you do not hunt through menus or wait for a developer. You tell Millie what you want, in your own words, and it is done.\n\nBigger header photo. Opening hours in the footer. A Danish version of the whole site.\n\nTry it at yourcosite.com\n\n#website #smallbusiness #AI #nocode",
    imageUrl: "https://www.yourcosite.com/social/004-ask.jpg",
    suggestedAt: "2026-11-23T17:30:00Z",
  },
  {
    inboxId: "005-emms-massage",
    caption:
      "Built with YourCoSite: Emms Massage.\n\nTake a look at emmsmassage.se. A real site, built through a conversation.\n\nWant one of your own? yourcosite.com\n\n#website #smallbusiness #madeinsweden #builtwithyourcosite",
    imageUrl: "https://www.yourcosite.com/social/005-emms-massage.jpg",
    suggestedAt: "2026-11-25T17:30:00Z",
  },
  {
    inboxId: "006-look",
    caption:
      "Change the whole look in one click.\n\nPick a style, an accent color and a font, and your entire site follows. Not happy? Undo is always one tap away.\n\nThis is the editor in YourCoSite, shown with a made up barbershop.\n\nTry it at yourcosite.com\n\n#website #smallbusiness #webdesign #branding #nocode",
    imageUrl: "https://www.yourcosite.com/social/006-look.jpg",
    suggestedAt: "2026-11-17T17:30:00Z",
  },
  {
    inboxId: "007-phones",
    caption:
      "One site, every screen.\n\nEvery YourCoSite site works on phones from day one. You can switch between desktop and mobile view while you edit, so you see what your customers see.\n\nThese are made up example sites, built through a conversation.\n\nyourcosite.com\n\n#website #mobiledesign #smallbusiness #webdesign",
    imageUrl: "https://www.yourcosite.com/social/007-phones.jpg",
    suggestedAt: "2026-11-19T17:30:00Z",
  },
  {
    inboxId: "008-layouts",
    caption:
      "Not sure how a section should look? Pick a layout.\n\nHero, gallery, menu, booking, map, reviews. Each comes in several layouts, and one click puts it on your page. Or just ask Millie.\n\nTry it at yourcosite.com\n\n#websitetips #smallbusiness #webdesign #nocode",
    imageUrl: "https://www.yourcosite.com/social/008-layouts.jpg",
    suggestedAt: "2026-11-21T17:30:00Z",
  },
  {
    inboxId: "009-sites",
    caption:
      "Different businesses, different looks, same conversation.\n\nA carpenter, an interior shop, an interior designer and a hair salon. Four made up example sites, all built with YourCoSite.\n\nSee more at yourcosite.com\n\n#builtwithyourcosite #website #smallbusiness #webdesign",
    imageUrl: "https://www.yourcosite.com/social/009-sites.jpg",
    suggestedAt: "2026-11-22T17:30:00Z",
  },
  {
    inboxId: "010-pages",
    caption:
      "Your pages and menu, in one place.\n\nAdd a page, rename it, move it in the menu. Or tell Millie what the new page should say and she writes it for you.\n\nTry it at yourcosite.com\n\n#websitetips #smallbusiness #AI #webdesign",
    imageUrl: "https://www.yourcosite.com/social/010-pages.jpg",
    suggestedAt: "2026-11-24T17:30:00Z",
  },
  {
    inboxId: "011-booking",
    caption:
      "Make booking the easiest thing to do.\n\n1. Put one clear button, like Book a table, in the top corner and in the first screen.\n2. Use words that say what happens next. Book a table beats Submit.\n3. Keep the same button on every page, so nobody has to go looking.\n\nA customer who is ready to book should never have to hunt for how.\n\nYour site, built through a conversation: yourcosite.com\n\n#websitetips #smallbusiness #restaurant #webdesign",
    imageUrl: "https://www.yourcosite.com/social/011-booking.jpg",
    suggestedAt: "2026-11-30T17:30:00Z",
  },
  {
    inboxId: "012-news",
    caption:
      "Share news, offers and events on your site.\n\nIn YourCoSite you write an update, add a photo, and publish it to your news list. Save a draft for later, or take a post down again with one click. Or just tell Millie what you want to announce.\n\nThis is the editor, shown with a made up barbershop.\n\nTry it at yourcosite.com\n\n#website #smallbusiness #AI #nocode",
    imageUrl: "https://www.yourcosite.com/social/012-news.jpg",
    suggestedAt: "2026-12-02T17:30:00Z",
  },
  {
    inboxId: "013-mobile-check",
    caption:
      "Look at your site on a phone before you share it.\n\n1. Open your site on your own phone, not just on a computer.\n2. Check that the main button is easy to tap with a thumb.\n3. Read the first screen. Can you tell what you offer within a few seconds?\n\nMost people will meet your site on a small screen, so that is the one to get right.\n\nYour site, built through a conversation: yourcosite.com\n\n#websitetips #mobiledesign #smallbusiness #webdesign",
    imageUrl: "https://www.yourcosite.com/social/013-mobile-check.jpg",
    suggestedAt: "2026-12-03T17:30:00Z",
  },
  {
    inboxId: "014-improve",
    caption:
      "Get tips on how to be found on Google.\n\nThe Improve tab in YourCoSite looks at your site and shows what could be better, like a missing page description or photos without alt text. Many things are fixed for you automatically. For the rest, one click on Fix with Millie.\n\nShown with a made up barbershop.\n\nTry it at yourcosite.com\n\n#websitetips #smallbusiness #seo #nocode",
    imageUrl: "https://www.yourcosite.com/social/014-improve.jpg",
    suggestedAt: "2026-12-04T17:30:00Z",
  },
  {
    inboxId: "015-prices",
    caption:
      "Show your prices.\n\n1. Give prices their own page, and link to it from the menu.\n2. List what is included, so the price does not need explaining.\n3. If a price varies, say what it depends on.\n\nPeople who can see what it costs feel safer getting in touch, and you answer fewer of the same questions.\n\nYour site, built through a conversation: yourcosite.com\n\n#websitetips #smallbusiness #pricing #webdesign",
    imageUrl: "https://www.yourcosite.com/social/015-prices.jpg",
    suggestedAt: "2026-12-06T17:30:00Z",
  },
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
    inboxId: "026-contact-info",
    caption:
      "Make it easy to find you.\n\n1. Put your opening hours and address on one clear section, not buried in the footer.\n2. Add a phone number or email people can tap on their phone.\n3. Update it when something changes, like holiday hours.\n\nSomeone who wants to visit should know when you are open in a few seconds.\n\nIn YourCoSite, Millie can add an Opening hours and address section for you. Shown with a made up barbershop.\n\nyourcosite.com\n\n#websitetips #smallbusiness #webdesign #nocode",
    imageUrl: "https://www.yourcosite.com/social/026-contact-info.jpg",
    suggestedAt: "2026-12-14T17:30:00Z",
  },
  {
    inboxId: "027-versions",
    caption:
      "Changed your mind? Go back.\n\nBefore every change in YourCoSite, a copy of your site is saved. Open Previous versions, pick one, and your site looks like it did then. Your current site is saved too, so you can undo the undo.\n\nThat makes it safe to try new things.\n\nShown with a made up barbershop.\n\nTry it at yourcosite.com\n\n#website #smallbusiness #AI #nocode",
    imageUrl: "https://www.yourcosite.com/social/027-versions.jpg",
    suggestedAt: "2026-12-15T17:30:00Z",
  },
  {
    inboxId: "028-first-photo",
    caption:
      "One strong photo, first.\n\n1. Pick the photo that shows what you do best, and put it at the very top.\n2. Choose one with room for text, so the headline stays easy to read.\n3. Check it on a phone. The crop is different on a small screen.\n\nThe first picture sets the mood for the whole site.\n\nThese are made up example sites, built through a conversation: yourcosite.com\n\n#websitetips #smallbusiness #photography #webdesign",
    imageUrl: "https://www.yourcosite.com/social/028-first-photo.jpg",
    suggestedAt: "2026-12-17T17:30:00Z",
  },
  {
    inboxId: "029-reviews",
    caption:
      "Show what customers say.\n\nThe Reviews section comes in several layouts: one big quote, cards side by side, a quote over a full image, or a carousel you can flip through. Pick one, and write in the words your customers really used.\n\nThe quotes here are made up, from a made up barbershop.\n\nTry it at yourcosite.com\n\n#website #smallbusiness #webdesign #nocode",
    imageUrl: "https://www.yourcosite.com/social/029-reviews.jpg",
    suggestedAt: "2026-12-18T17:30:00Z",
  },
  {
    inboxId: "030-one-visitor",
    caption:
      "Write for one visitor.\n\n1. Picture one real customer and write as if you were talking to them.\n2. Say what you do in plain words, and skip the buzzwords.\n3. End with one clear next step, like Book a visit.\n\nA site that sounds like a person is easier to trust than one that sounds like a brochure.\n\nThese are made up example sites, built through a conversation: yourcosite.com\n\n#websitetips #smallbusiness #copywriting #webdesign",
    imageUrl: "https://www.yourcosite.com/social/030-one-visitor.jpg",
    suggestedAt: "2026-12-20T17:30:00Z",
  },
];
