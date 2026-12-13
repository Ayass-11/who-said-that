const joinForm = document.querySelector(".join");
const inviteCode = /^#join=([A-Z2-9]{5})$/i.exec(location.hash);
const codeInput = joinForm.elements.code;
if (inviteCode) {
  codeInput.value = inviteCode[1].toUpperCase();
  joinForm.querySelector('[value="create"]').disabled = true;
  joinForm.querySelector('[value="create"]').hidden = true;
  joinForm.querySelector("hr").hidden = true;
  joinForm.querySelector('[value="join"]').classList.remove("outline");
}
codeInput.addEventListener("input", () => {
  codeInput.value = codeInput.value.toUpperCase().replace(/\s/g,"");
});
joinForm.addEventListener("keydown", event => {
  if (event.key === "Enter" && event.target.tagName === "INPUT") {
    event.preventDefault();
    joinForm.requestSubmit(joinForm.querySelector(codeInput.value ? '[value="join"]' : '[value="create"]'));
  }
});
if (location.hash==="#expired") {
  const notice=document.createElement("p");
  notice.setAttribute("role","status");
  notice.textContent=t("Lobi bağlantın sona erdi.");
  joinForm.prepend(notice);
}
