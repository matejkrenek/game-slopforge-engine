// The program for Windows and Linux
export default {
  about: 'The program for Windows and Linux, unpacked in a .zip',
  async make({ apps, zip, file }) {
    const made = await apps();
    zip(made.win32, file('windows.zip'));
    zip(made.linux, file('linux.zip'));
  }
};
