package de.projektunterbewusstsein.pretradecheck;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(PreTradeNativePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
