(() => {
  const byId = (id) => document.getElementById(id);
  const eventForm = byId("event"), storyForm = byId("story"), review = byId("review");
  const panels = [eventForm, storyForm, review], storageKey = "moment-night.draft.v1";
  const fields = [...eventForm.elements, ...storyForm.elements].filter(el => el.name);
  let brief = null, photoURL = null;
  function rawData() {
    return Object.fromEntries(fields.map(field => [field.name, field.value]));
  }
  const party = () => eventForm.elements.format.value === "party";
  function updateFormat() {
    const isParty = party();
    byId("star-label").textContent = isParty ? "Guest of honor’s name" : "First lead’s name";
    byId("second-field").hidden = isParty;
    eventForm.elements.second.disabled = isParty;
    eventForm.elements.second.required = !isParty;
    const prompts = isParty
      ? ["What occasion brings everyone together?", "What inside joke will the guest of honor enjoy?", "What should the host say as the toast begins?"]
      : ["Where did it begin?", "Which detail would your friends recognize?", "How should the film lead into your entrance?"];
    prompts.forEach((value,i) => { byId("q"+(i+1)).textContent = value; });
  }
  function step(index, focus = true) {
    panels.forEach((panel,i) => { panel.hidden = i !== index; });
    [...byId("steps").children].forEach((li,i) => {
      if (i===index) li.setAttribute("aria-current","step"); else li.removeAttribute("aria-current");
    });
    if (focus) panels[index].querySelector("h3").focus();
    byId("notice").textContent = "";
  }
  function invalidate() {
    brief = null;
    byId("approved").checked = false;
    toggleExport();
    byId("print-sheet").replaceChildren();
  }
  function toggleExport() {
    const disabled = !(brief && byId("approved").checked);
    byId("download").disabled = disabled;
    byId("cue").disabled = disabled;
  }
  function validate(form) {
    for (const field of form.querySelectorAll("[required]")) {
      if (!field.disabled) field.setCustomValidity(field.value.trim() ? "" : "Please complete this field.");
    }
    return form.reportValidity();
  }
  fields.forEach(field => field.addEventListener("input", () => {field.setCustomValidity("");invalidate();}));
  eventForm.elements.format.addEventListener("change", updateFormat);
  document.querySelectorAll("[data-format]").forEach(btn => btn.addEventListener("click", () => {
    eventForm.elements.format.value = btn.dataset.format;
    updateFormat(); invalidate(); step(0); byId("studio").scrollIntoView();
  }));
  eventForm.addEventListener("submit", e => { e.preventDefault(); if(validate(eventForm)) step(1); });
  byId("back-event").addEventListener("click", () => step(0));
  byId("back-story").addEventListener("click", () => {invalidate(); step(1);});
  function node(tag, text) {const el=document.createElement(tag);el.textContent=text;return el;}
  storyForm.addEventListener("submit", e => {
    e.preventDefault();
    if (!validate(storyForm)) return;
    try { brief = MomentStudio.makeBrief(rawData()); }
    catch (error) { step(0);byId("notice").textContent = error.message;return; }
    byId("review-heading").textContent = brief.title+" · "+brief.cast.join(" & ")+" · "+brief.durationSeconds+" seconds";
    const list = byId("beats");list.replaceChildren();
    for (const scene of brief.scenes) {
      const li = document.createElement("li");
      li.append(node("small",scene.startSecond+"–"+scene.endSecond+"s"),node("strong",scene.title),node("p",scene.text));
      list.append(li);
    }
    byId("quote").textContent = "Pilot price to test: €"+brief.indicativePrice.amount+". No charge or reservation in this demo.";
    step(2);toggleExport();
  });
  byId("approved").addEventListener("change",toggleExport);
  byId("download").addEventListener("click", () => {
    if (!brief || !byId("approved").checked) return;
    const approvedBrief = {...brief,status:"locally_approved_storyboard",approvedAt:new Date().toISOString()};
    const url=URL.createObjectURL(new Blob([JSON.stringify(approvedBrief,null,2)],{type:"application/json"}));
    const a=document.createElement("a"); a.href=url; a.download="moment-production-brief.json";
    document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
    byId("notice").textContent="Production brief exported.";
  });
  byId("cue").addEventListener("click", () => {
    if (!brief || !byId("approved").checked) return;
    const el=byId("print-sheet");el.replaceChildren();
    const elLang=brief.filmLanguage === "el";
    el.lang=brief.filmLanguage;
    el.append(node("h1",elLang?"Οδηγίες προβολής":"Venue cue sheet"),
      node("p",brief.title+" · "+brief.cast.join(" & ")),
      node("p",[brief.venue,brief.eventDate].filter(Boolean).join(" · ")),
      node("p",elLang?"Προσχέδιο για πρόβα. Εκκρεμεί η παράδοση του τελικού αρχείου.":"Rehearsal draft. Final media delivery is pending."),
      node("p",elLang?"Δοκιμάστε την εικόνα και τον ήχο εκτός σύνδεσης πριν την είσοδο.":"Test the local file on the venue screen and sound system before doors open."));
    for(const scene of brief.scenes) el.append(node("p",scene.startSecond+"–"+scene.endSecond+"s · "+scene.title));
    el.append(node("p",brief.venueCue));
    window.print();
  });
  function releasePhoto() {
    if(photoURL) URL.revokeObjectURL(photoURL);
    photoURL=null;byId("photo-preview").removeAttribute("src");byId("photo-wrap").hidden=true;
  }
  byId("photo").addEventListener("change", () => {
    releasePhoto();byId("photo-status").textContent="";
    const f=byId("photo").files[0];if(!f)return;
    if(!["image/jpeg","image/png","image/webp"].includes(f.type) || f.size>8*1024*1024){
      byId("photo").value="";byId("photo-status").textContent="Choose a JPEG, PNG or WebP under 8 MB.";return;
    }
    photoURL=URL.createObjectURL(f);byId("photo-preview").src=photoURL;byId("photo-wrap").hidden=false;
  });
  byId("photo-preview").addEventListener("error",()=>{releasePhoto();byId("photo").value="";byId("photo-status").textContent="This image could not be opened.";});
  byId("remove-photo").addEventListener("click",()=>{releasePhoto();byId("photo").value="";byId("photo-status").textContent="Photo removed.";});
  byId("save").addEventListener("click", () => {
    try {
      localStorage.setItem(storageKey,JSON.stringify({version:1,data:MomentStudio.normalize(rawData())}));
      byId("storage").textContent="Text saved. Photos stay in this session.";byId("erase").hidden=false;
    } catch {byId("storage").textContent="This browser could not save the draft.";}
  });
  byId("erase").addEventListener("click", () => {
    try {localStorage.removeItem(storageKey);byId("storage").textContent="Saved copy removed from this device.";byId("erase").hidden=true;}
    catch {byId("storage").textContent="This browser could not remove the saved draft.";}
  });
  try {
    const stored = localStorage.getItem(storageKey);
    if(stored){
      byId("erase").hidden=false;
      const parsed=JSON.parse(stored);
      if(parsed.version===1 && parsed.data && typeof parsed.data==="object"){
        const restored=MomentStudio.normalize(parsed.data);
        fields.forEach(f=>{f.value=restored[f.name]||"";});
        byId("storage").textContent="Saved text restored.";
      }
    }
  } catch {byId("storage").textContent="Saved draft unavailable.";}
  updateFormat();
  const dialog=byId("player"), movie=byId("movie");
  function showMovie(){dialog.showModal(); movie.play().catch(()=>{});}
  byId("watch-top").addEventListener("click",showMovie);
  byId("watch-poster").addEventListener("click",showMovie);
  byId("close-video").addEventListener("click",()=>dialog.close());
  dialog.addEventListener("close",()=>movie.pause());
})();
