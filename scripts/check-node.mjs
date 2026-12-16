const [maj, min] = process.versions.node.split('.').map(Number);
if (maj < 22 || (maj === 22 && min < 13)) {
  console.error(`\n[ERRO] Node.js ${process.versions.node} detectado. Este projeto precisa do Node.js 22.13 ou superior.\nBaixe a versao LTS em https://nodejs.org e abra o terminal novamente.\n`);
  process.exit(1);
}
