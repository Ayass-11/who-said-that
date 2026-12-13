// The avatar ID is never interpolated into SVG markup.
function face(id) {
  const index = Math.max(0,Array.from("🐸🐙🐥🦊🐼👾🐳🐱").indexOf(id));
  const color=["#9be059","#ff839d","#ffcf46","#ff975c","#fff","#bc97ff","#75caff","#ffbd61"][index];
  const ears=[
    '<circle cx="18" cy="21" r="11"/><circle cx="46" cy="21" r="11"/>',
    '<path d="M10 38Q-2 60 17 51Q25 66 32 50Q40 66 46 51Q66 59 54 38"/>',
    '<path d="M32 18L23 5L33 10L41 4L39 18"/>',
    '<path d="M9 34L6 5L29 20H35L58 5L55 34"/>',
    '<g fill="#25153f"><circle cx="14" cy="17" r="11"/><circle cx="50" cy="17" r="11"/></g>',
    '<path d="M21 21L13 4L29 18H35L51 4L43 21M12 26H2V42H12M52 26H62V42H52"/>',
    '<path d="M32 18Q15 2 24 3Q30 2 32 12Q36 0 44 4Q49 9 32 18"/>',
    '<path d="M10 34V6L29 19H35L54 6V34"/>'
  ];
  const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");
  svg.setAttribute("viewBox","0 0 64 64");
  svg.setAttribute("class","face");
  svg.setAttribute("aria-hidden","true");
  const eyes=index===4?'<g fill="#25153f"><ellipse cx="20" cy="32" rx="9" ry="10"/><ellipse cx="44" cy="32" rx="9" ry="10"/></g>':"";
  const mouth=index===2?'<path d="M23 39L32 34L41 39L32 45Z" fill="#ff8152"/>':
    '<path d="M26 40Q32 48 38 40" fill="none" stroke-linecap="round"/>';
  svg.innerHTML='<g fill="'+color+'" stroke="#25153f" stroke-width="3" stroke-linejoin="round">'+ears[index]+
    '<rect x="8" y="15" width="48" height="39" rx="'+(index===5?8:19)+'"/>'+eyes+
    '<g stroke="none" fill="'+(index===4?"white":"#25153f")+'"><circle cx="21" cy="31" r="4"/><circle cx="43" cy="31" r="4"/></g>'+mouth+'</g>';
  return svg;
}
document.querySelectorAll(".avatars input").forEach(input=>{
  input.setAttribute("aria-label",input.value);
  input.nextElementSibling.replaceChildren(face(input.value));
});
