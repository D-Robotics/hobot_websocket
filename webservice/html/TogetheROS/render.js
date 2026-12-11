function RenderFrame(canvasObj, canvasOjb2, info1, info2, videoId, performance) {
  this.videoId = videoId;
  this.imgMain = document.getElementById(videoId);
  this.info1 = document.getElementById(info1);
  this.info2 = document.getElementById(info2);
  this.performance = document.getElementById(performance);
  this.smartCanvas1 = new HCanvas(canvasObj);
  this.smartCanvas2 = new HCanvas(canvasOjb2);
}

/**
 * 渲染页面
 * @param {*} frame
 */
RenderFrame.prototype.render = function (frame) {
  if (frame.imageBlob) {
    let obj = this.smartCanvas1.getImageWH()
    if (obj.w !== frame.imageWidth || obj.h !== frame.imageHeight) {
      this.smartCanvas1.changeImageWH(frame.imageWidth, frame.imageHeight);
      this.smartCanvas2.changeImageWH(frame.imageWidth, frame.imageHeight);
      changeImgShow(frame.imageWidth, frame.imageHeight);
    }
    this.canvasOffset = this.calculateOffset(frame.imageWidth, frame.imageHeight);
    var urlCreator = window.URL || window.webkitURL;
    var imageUrl = urlCreator.createObjectURL(frame.imageBlob);
    this.renderVideo(imageUrl, frame);
    setTimeout(function () {
      urlCreator.revokeObjectURL(imageUrl);
    }, 10);
    // requestAnimationFrame(() => {
    //   
    // });
  }
  if (frame.performance.length) {
    this.renderPerformance(frame.performance);
  }
}

/**
 * 渲染视频流
 * @param {*} imageUrl
 */

RenderFrame.prototype.renderVideo = function (imageUrl, frame) {
  var _this = this;
  this.imgMain.src = imageUrl;
  this.imgMain.onload = function () {
    // 人脸马赛克图层: 新帧像素就绪后重画补丁 (原图不重编码)
    if (messageShowSelect.floatMatrixsMask) {
      _this.applyMosaic(frame);
    } else if (_this.mosaicLayer) {
      // 取消勾选后清除残留补丁
      _this.mosaicCtx.clearRect(0, 0, _this.mosaicLayer.width, _this.mosaicLayer.height);
    }
    _this.renderFrameStart(frame);
  }
}

// 收集所有 target_img 多边形 (mask 点集, 图像像素坐标)
RenderFrame.prototype.collectMaskPolys = function (frame) {
  var polys = [];
  (frame.smartMsgData || []).map(item => {
    if (item && item.segmentation) {
      item.segmentation.map(seg => {
        if (seg.type === 'target_img' && seg.data && seg.data.length > 2) {
          polys.push(seg.data);
        }
      });
    }
  });
  return polys;
}

// 马赛克图层: 插在原图 img 与画框 canvas 之间 (DOM 顺序即堆叠顺序)
RenderFrame.prototype.ensureMosaicLayer = function () {
  if (this.mosaicLayer) return this.mosaicLayer;
  var cvs = document.createElement('canvas');
  cvs.className = 'layer';
  this.imgMain.parentNode.insertBefore(cvs, this.imgMain.nextSibling);
  this.mosaicLayer = cvs;
  this.mosaicCtx = cvs.getContext('2d');
  return cvs;
}

// 人脸区域马赛克: 只把多边形区域的像素化补丁画到图层上, 原图不重编码
RenderFrame.prototype.applyMosaic = function (frame) {
  var polys = this.collectMaskPolys(frame);
  var layer = this.ensureMosaicLayer();
  var ctx = this.mosaicCtx;
  var img = this.imgMain;
  var w = img.naturalWidth, h = img.naturalHeight;
  if (layer.width !== w || layer.height !== h) {
    layer.width = w || 1;
    layer.height = h || 1;
  }
  // 清上一帧补丁 (无多边形时图层保持透明, 原图直接透出)
  ctx.clearRect(0, 0, layer.width, layer.height);
  if (!polys.length || !w || !h) return;
  polys.map(pts => {
    var minX = w, minY = h, maxX = 0, maxY = 0;
    pts.map(p => {
      minX = Math.min(minX, p['x_']);
      maxX = Math.max(maxX, p['x_']);
      minY = Math.min(minY, p['y_']);
      maxY = Math.max(maxY, p['y_']);
    });
    minX = Math.max(0, minX);
    minY = Math.max(0, minY);
    maxX = Math.min(w, maxX);
    maxY = Math.min(h, maxY);
    var bw = maxX - minX, bh = maxY - minY;
    if (bw < 4 || bh < 4) return;
    // 马赛克块大小随人脸大小缩放, 小脸不低于 8px 块
    var cell = Math.max(8, Math.round(Math.min(bw, bh) / 6));
    var tw = Math.max(1, Math.round(bw / cell));
    var th = Math.max(1, Math.round(bh / cell));
    var tiny = document.createElement('canvas');
    tiny.width = tw;
    tiny.height = th;
    var tctx = tiny.getContext('2d');
    tctx.drawImage(img, minX, minY, bw, bh, 0, 0, tw, th);
    ctx.save();
    ctx.beginPath();
    pts.map((p, i) => {
      if (i === 0) ctx.moveTo(p['x_'], p['y_']);
      else ctx.lineTo(p['x_'], p['y_']);
    });
    ctx.closePath();
    ctx.clip();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(tiny, 0, 0, tw, th, minX, minY, bw, bh);
    ctx.restore();
  });
}

// 性能数据
RenderFrame.prototype.renderPerformance = function (performance) {
  let html = '';
  performance.map((item) => {
    html += `${item['type_']}: ${item['valueString_']}&nbsp;&nbsp;&nbsp;`
  })
  this.performance.innerHTML = html;
}


RenderFrame.prototype.renderFrameStart = function ({ smartMsgData }) { // frame
  this.smartCanvas1.clear();
  this.smartCanvas2.clear();
  let htmls1 = '';
  let htmls2 = '';
  if (smartMsgData.length) {
    smartMsgData.map(item => {
      if (item) {
        if (item.boxes.length) {
          this.renderFrameBoxes(item.boxes, item.fall.fallShow);
          if (item.attributes && item.attributes.box &&
              (messageShowSelect.boxLabel || item.attributes.attributes.length)) {
            htmls1 += this.renderAttributes(item.attributes, item.id);
          }
        }
        if (item.fall.fallShow) {
          htmls2 += this.createAlertHtml(item.fall);
        }
        if (item.points.length) {
          this.renderFramePoints(item.points);
        }
        if (item.segmentation.length) {
          this.segmentation(item.segmentation);
        }
      }
    })
  }
  this.info1.innerHTML = htmls1;
  this.info2.innerHTML = htmls2;
  // console.timeEnd('渲染计时器')
}

// 渲染轮廓框
RenderFrame.prototype.renderFrameBoxes = function (boxes, fall) {
  let color = undefined
  if (fall) {
    color = [254, 108, 113];
  }
  boxes.map(item => {
    // drawBodyBoxId, box with gender color takes precedence
    this.smartCanvas1.drawBodyBox(item.p1, item.p2, item.color || color);
    // this.smartCanvas1.drawBodyBox(item.p1, item.p2, color,  id);
  })
}

// 渲染骨骼线
RenderFrame.prototype.renderFramePoints = function (points) {
  points.map(item => {
    switch (item.type) {
      case "hand_landmarks":
        this.smartCanvas1.drawHandSkeleton(item.skeletonPoints);
        break;
      case "corner":
        this.smartCanvas1.drawArcPoint(item.skeletonPoints, "#0ff");
        break;
      case "lmk_106pts":
        this.smartCanvas1.drawArcPoint(item.skeletonPoints, "#0ff", item.diameterSize);
        break;
      case "parking":
        this.smartCanvas1.drawParkingPoint(item.skeletonPoints);
        break;
      default:
        this.smartCanvas1.drawSkeleton(item.skeletonPoints);
        break;
    }
  })
}

RenderFrame.prototype.createTemplateAttributesHtml = function (attributes, id, className, top, left) {
  let html = `<li class="${className}" style="top:${top}; left:${left}"><ol>`
  // 检测框类别+ID 标签 (右栏 boxLabel 开关, 默认不勾选); 属性行仍走 Classification information
  if (messageShowSelect.boxLabel && typeof attributes.type !== 'undefined') {
    html += `<li class="${attributes.type}">${attributes.type}
      ${typeof id !== 'undefined' && id > 0 ? `: ${id}`: ''}
      ${typeof attributes.score !== 'undefined' && attributes.score > 0 ? `(${attributes.score.toFixed(3)})` : ''}
    </li>`
  }
  if (attributes.attributes.length) {
    attributes.attributes.map(val => {
      html += `<li class="${val.type}">${val.type}: <span class="${val.type === 'gesture' ? 'gesture' : ''}">${val.value || ''}</span>
        ${typeof val.score !== 'undefined' && val.score > 0 ? `(${val.score.toFixed(3)})` : ''}
      </li>`;
    });
  }
  html += '</ol></li>'
  return html;
}

// 计算canvas像素和屏幕像素之间的比例关系以及偏移量
RenderFrame.prototype.calculateOffset = function (width, height) {
  // const parentEle = this.imgMain.parentNode;
  const canvasWidth = this.imgMain.offsetWidth;
  const canvasHeight = this.imgMain.offsetHeight;

  // const canvasoffsetX = this.imgMain.offsetLeft + parentEle.offsetLeft;
  // const canvasoffsetY = this.imgMain.offsetTop + parentEle.offsetTop;

  const xScale = canvasWidth / width;
  const yScale = canvasHeight / height;
  return {
    xScale,
    yScale,
    // offsetX: canvasoffsetX,
    // offsetY: canvasoffsetY
  };
}

// 渲染属性框
RenderFrame.prototype.renderAttributes = function (attributes, id) {
  let box = attributes.box;
  let len = attributes.attributes.length;
  if (messageShowSelect.boxLabel && typeof attributes.type !== 'undefined') {
    len += 1;
  }
  let className = 'attribute-panel small';
  let left = box.p1.x * this.canvasOffset.xScale - 12
  let top = box.p1.y * this.canvasOffset.yScale;

  if (top - len * 40 >= 0) {
    top = top - len * 40
  }
  let html = this.createTemplateAttributesHtml(attributes, id, className, top + 'px', left + 'px');
  return html
}

RenderFrame.prototype.createTemplateAlertHtml = function (score, top, left) {
  let html = `<li class="alert" style="top:${top}; left:${left}">
    <p class="img"><img src="../assets/images/danger.png" width="16px" alt=""/>有人摔倒啦</p>
  `
  if (typeof score !== 'undefined' && score > 0) {
    html += `<p>score: ${score.toFixed(3)}</p>`;
  }
  html + `</li>`
  return html;
}

// 摔倒弹窗提示
RenderFrame.prototype.createAlertHtml = function (fall) {
  if (!fall.box) {
    return;
  }
  let box = fall.box
  let html = ''
  if (fall.value === 1) {
    if (box.p1.y <= 1) {
      return;
    }
    let x = box.p2.x * this.canvasOffset.yScale - box.p1.x * this.canvasOffset.yScale
    let left = box.p2.x * this.canvasOffset.xScale - x + 'px';
    let top = box.p1.y * this.canvasOffset.yScale - 3 + 'px';
    html = this.createTemplateAlertHtml(fall.score, top, left);
  }
  return html
}

// 分割
RenderFrame.prototype.segmentation = function (segmentation) {
  segmentation.map(item => {
    if (item.data && item.data.length) {
      if (item.type === 'full_img') {
        this.smartCanvas2.drawFloatMatrixs(item);
      }
    }
  })
}

function changeImgShow(width, height) {
  window.onresize = function () { 
    changeImgShow(width, height);
    return;
  }
  const video = document.querySelector('.video');
  const cam = document.querySelectorAll('.cam');

  const widthRadio = video.offsetWidth / width
  const heihgtRadio = video.offsetHeight / height
  const ratio = widthRadio - heihgtRadio

  if (ratio < 0) {
    widths = '100%';
    heights = height * widthRadio + 'px';
  } else {
    widths = width * heihgtRadio + 'px'
    heights = '100%'
  }
  Array.from(cam).map((item) => {
    item.style.width = widths
    item.style.height = heights
  })
}