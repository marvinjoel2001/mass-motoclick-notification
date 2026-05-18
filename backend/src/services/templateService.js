function interpolateMessage(template, driver) {
  return template.replace(/{{\s*(\w+)\s*}}/g, (_, key) => {
    return driver[key] !== undefined && driver[key] !== null ? String(driver[key]) : "";
  });
}

module.exports = { interpolateMessage };
