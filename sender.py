import sys
from pathlib import Path
import qrcode
from PyQt6.QtWidgets import QApplication,QWidget,QVBoxLayout,QHBoxLayout,QPushButton,QSpinBox,QLabel,QFileDialog
from PyQt6.QtCore import QTimer,Qt
from PyQt6.QtGui import QImage,QPainter

from encoder import Encoder

class Screen(QWidget):
    def __init__(self):super().__init__();self.images=[];self.grid=2;self.setMinimumSize(400,400)
    def paintEvent(self,e):
        p=QPainter(self);p.fillRect(self.rect(),Qt.GlobalColor.white);cell=min(self.width(),self.height())//self.grid;ox=(self.width()-cell*self.grid)//2;oy=(self.height()-cell*self.grid)//2
        for i,img in enumerate(self.images):
            scale=cell//img.width()
            if scale<1:continue
            s=img.width()*scale;p.drawImage(ox+i%self.grid*cell+(cell-s)//2,oy+i//self.grid*cell+(cell-s)//2,img.scaled(s,s,Qt.AspectRatioMode.IgnoreAspectRatio,Qt.TransformationMode.FastTransformation))
class App(QWidget):
    def __init__(self):
        super().__init__();self.setWindowTitle('OpticalLink');self.path=None;self.seq=0;self.timer=QTimer(self);self.timer.timeout.connect(self.tick);v=QVBoxLayout(self);h=QHBoxLayout();v.addLayout(h)
        b=QPushButton('Choose file');b.clicked.connect(self.choose);h.addWidget(b);self.label=QLabel('No file');h.addWidget(self.label)
        self.fps=QSpinBox();self.fps.setRange(1,30);self.fps.setValue(15);self.size=QSpinBox();self.size.setRange(128,1500);self.size.setValue(512);self.grid=QSpinBox();self.grid.setRange(1,3);self.grid.setValue(2)
        for name,w in [('FPS',self.fps),('Bytes',self.size),('Grid',self.grid)]:h.addWidget(QLabel(name));h.addWidget(w)
        self.start=QPushButton('Start / stop');self.start.clicked.connect(self.toggle);h.addWidget(self.start);self.screen=Screen();v.addWidget(self.screen,1);self.status=QLabel('');v.addWidget(self.status)
    def choose(self):
        self.timer.stop();p,_=QFileDialog.getOpenFileName(self,'File');
        if p:self.path=p;self.label.setText(Path(p).name)
    def toggle(self):
        if self.timer.isActive():self.timer.stop();return
        if not self.path:return
        try:
            self.enc=Encoder(self.path,self.size.value())
        except (OSError,ValueError) as error:
            self.status.setText(str(error))
            return
        self.seq=0;self.screen.grid=self.grid.value();self.timer.start(round(1000/self.fps.value()));self.tick()
    def tick(self):
        imgs=[]
        for _ in range(self.screen.grid**2):
            q=qrcode.QRCode(error_correction=qrcode.constants.ERROR_CORRECT_M,box_size=1,border=4);q.add_data(self.enc.packet(self.seq),optimize=0);q.make(fit=True);m=q.get_matrix();n=len(m);raw=bytes(0 if x else 255 for row in m for x in row);imgs.append(QImage(raw,n,n,n,QImage.Format.Format_Grayscale8).copy());self.seq+=1
        self.screen.images=imgs;self.screen.update();self.status.setText(f'Packets generated: {self.seq}')
if __name__=='__main__':
    app=QApplication(sys.argv);w=App();w.showMaximized();sys.exit(app.exec())
