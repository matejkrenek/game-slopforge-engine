// The game for any server of plain files
export default {
  about: 'The page for players in a .zip, for any web server',
  make({ site, zip, file }) { zip(site(), file('web.zip')); }
};
