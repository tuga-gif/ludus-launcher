

(function() {
  var _cache = {};

  window.play = function(filename) {

    if (_cache[filename]) {
      _cache[filename].currentTime = 0;
      _cache[filename].play().catch(function(){});
      return;
    }

    var audio = new Audio('sons/' + filename);
    audio.volume = 0.5;
    audio.preload = 'auto';
    _cache[filename] = audio;
    audio.play().catch(function(){});
  };

  window.setVolume = function(filename, vol) {
    if (_cache[filename]) _cache[filename].volume = vol;
  };

})();
