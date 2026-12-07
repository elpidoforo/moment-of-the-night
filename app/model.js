/* Shared by the browser and Node's built-in test runner. */
function createStudioModel() {
  const offers = Object.freeze({
    wedding: {title: "The Entrance", seconds: 75, priceEUR: 199, breaks: [0, 20, 55, 75]},
    party: {title: "The Toast", seconds: 60, priceEUR: 79, breaks: [0, 15, 43, 60]}
  });
  const labels = {
    en: {
      wedding: ["How it began", "The detail only you know", "The entrance"],
      party: ["Meet the guest of honor", "The inside joke", "Raise a glass"],
      cue: {wedding: "On the last frame, bring up the entrance music and announce the couple.", party: "On the last frame, hand the microphone to the person giving the toast."}
    },
    el: {
      wedding: ["Πώς ξεκίνησαν όλα", "Η δική σας λεπτομέρεια", "Η είσοδος"],
      party: ["Το τιμώμενο πρόσωπο", "Το αστείο της παρέας", "Η πρόποση"],
      cue: {wedding: "Στο τελευταίο καρέ, ξεκινήστε τη μουσική της εισόδου και αναγγείλετε το ζευγάρι.", party: "Στο τελευταίο καρέ, δώστε το μικρόφωνο στο άτομο που θα κάνει την πρόποση."}
    }
  };
  const limits = {lead:50, second:50, venue:90, date:10, origin:360, detail:360, ending:360, offlimits:220};
  function normalize(input = {}) {
    const data = {format:input.format === "party" ? "party" : "wedding", language:input.language === "el" ? "el" : "en"};
    for (const [key, max] of Object.entries(limits)) {
      data[key] = typeof input[key] === "string" ? input[key].trim().slice(0, max) : "";
    }
    if (data.format === "party") data.second = "";
    return data;
  }
  function makeBrief(raw) {
    const d = normalize(raw);
    for (const name of ["lead", "origin", "detail", "ending", ...(d.format === "wedding" ? ["second"] : [])]) {
      if (!d[name]) throw new Error("Complete the event and all three story beats.");
    }
    const offer = offers[d.format], copy = labels[d.language];
    const scenes = [d.origin,d.detail,d.ending].map((text,i) => ({
      startSecond:offer.breaks[i], endSecond:offer.breaks[i+1], title:copy[d.format][i], text
    }));
    return {schemaVersion:1, status:"local_storyboard_draft", format:d.format, title:offer.title,
      filmLanguage:d.language, cast:[d.lead, d.second].filter(Boolean),
      eventDate:d.date || null, venue:d.venue || null, topicsToAvoid:d.offlimits,
      durationSeconds:offer.seconds, scenes, venueCue:copy.cue[d.format],
      indicativePrice:{currency:"EUR",amount:offer.priceEUR}, assets:[], paymentStatus:"none"};
  }
  return {normalize, makeBrief, offers};
}
const MomentStudio = createStudioModel();
if (typeof module !== "undefined" && module.exports) module.exports = MomentStudio;
