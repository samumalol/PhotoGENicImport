const $=id=>document.getElementById(id);
$('last-shot').onclick=()=>$('review').showModal();
$('setup-button').onclick=()=>$('setup').showModal();
document.querySelectorAll('[data-close]').forEach(button=>button.onclick=()=>button.closest('dialog').close());
let photoURL;
$('file').onchange=event=>{const file=event.target.files[0];if(!file)return;if(photoURL)URL.revokeObjectURL(photoURL);photoURL=URL.createObjectURL(file);$('photo').src=photoURL;$('photo').hidden=false;$('empty').hidden=true;};
window.addEventListener('pagehide',()=>{if(photoURL)URL.revokeObjectURL(photoURL);});
