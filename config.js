// Cole aqui a URL "/exec" do Web App publicado no Google Apps Script.
window.WEDDING_UPLOAD_CONFIG = {
  endpointUrl: "https://script.google.com/macros/s/AKfycbyMmawNCzgQiF1Drky_Ff2NgkoJNhKe-RcJHMBpCEsoJFh-ChaaL3igl2KhAe6sIEHSGA/exec",
  maxImageDimension: 2560,
  jpegQuality: 0.88,
  maxRetries: 2,
  watermark: {
    enabled: true,
    src: "assets/logo-lr.png",
    scale: 0.11,
    marginRatio: 0.038,
    opacity: 0.9,
    lightColor: "#FBF8F3",
    darkLuminanceThreshold: 105
  }
};
