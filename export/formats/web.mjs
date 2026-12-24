// The game for any server of plain files
export default {
  about: 'The game as a page in a .zip, unpack it on any web server',
  make({ site, zip, file }) { zip(site(), file('web.zip')); }
};
